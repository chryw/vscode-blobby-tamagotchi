"""Check the shape and display limits of a bundled Field Notes pack."""
import datetime
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_text(value, maximum):
    require(
        isinstance(value, str) and value.strip()
        and len(value) <= maximum and all(" " <= c <= "~" for c in value),
        f"expected printable ASCII text of at most {maximum} characters",
    )


def check_date(value):
    require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value), "expected YYYY-MM-DD")
    return datetime.date.fromisoformat(value)


def check_id(value):
    require(isinstance(value, str) and re.fullmatch(r"[a-z0-9-]{1,32}", value), "invalid ID")


def validate(raw):
    require(len(raw) <= 32 * 1024, "pack exceeds 32 KiB")
    pack = json.loads(raw)
    require(isinstance(pack, dict), "pack must be an object")
    require(type(pack.get("schema")) is int and pack["schema"] == 2, "expected schema 2")
    check_id(pack.get("pack"))
    require(type(pack.get("version")) is int and pack["version"] > 0, "expected positive version")
    generated = check_date(pack.get("generated"))
    cards, retired = pack.get("cards"), pack.get("retired")
    require(isinstance(cards, list) and 1 <= len(cards) <= 16, "expected 1-16 cards")
    require(isinstance(retired, list), "retired must be an array")
    seen, slots = set(), set()
    for collection, is_retired in ((retired, True), (cards, False)):
        for i, card in enumerate(collection):
            try:
                require(isinstance(card, dict), "expected an object")
                cid = card.get("id")
                check_id(cid)
                require(cid not in seen, "duplicate or retired ID")
                seen.add(cid)
                slot = card.get("slot")
                require(type(slot) is int and 0 <= slot < 16 and slot not in slots, "invalid or duplicate slot")
                slots.add(slot)
                if is_retired:
                    check_text(card.get("reason"), 160)
                    continue
                kind = card.get("kind")
                require(kind in ("note", "puzzle", "joke"), "unknown card kind")
                for field, limit in (("title", 22), ("body", 360), ("explain", 170)):
                    try:
                        check_text(card.get(field), limit)
                    except ValueError as exc:
                        raise ValueError(f"{field}: {exc}") from exc
                if kind == "joke":
                    continue
                quiz = card.get("quiz")
                require(isinstance(quiz, dict), "expected a quiz")
                check_text(quiz.get("q"), 90)
                choices = quiz.get("choices")
                require(isinstance(choices, list) and len(choices) == 3, "expected three choices")
                for choice in choices:
                    check_text(choice, 32)
                require(len({choice.strip().casefold() for choice in choices}) == 3, "choices must differ")
                require(type(quiz.get("answer")) is int and 0 <= quiz["answer"] < 3, "invalid answer index")
                if kind == "puzzle":
                    continue
                check_text(card.get("tip"), 80)
                require(card.get("topic") in ("context", "tools", "workflow", "safety", "evals", "models"),
                        "unknown topic")
                source = card.get("source")
                require(isinstance(source, dict), "expected a source")
                check_text(source.get("title"), 160)
                check_text(source.get("url"), 512)
                url = urlsplit(source["url"])
                require(url.scheme == "https" and url.hostname and not url.username, "expected an HTTPS source URL")
                require(check_date(source.get("checked")) <= generated, "source checked after generation date")
            except ValueError as exc:
                name = "retired" if is_retired else "cards"
                raise ValueError(f"{name}[{i}]: {exc}") from exc


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: validate_pack.py PACK.json")
    try:
        validate(Path(sys.argv[1]).read_bytes())
    except (OSError, ValueError) as exc:
        sys.exit(f"Invalid pack: {exc}")
    print("Field Notes pack: PASS")
