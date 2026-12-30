#!/usr/bin/env python3
"""Package the exact verified firmware and repository listing materials."""

import hashlib
from pathlib import Path
import re
import zipfile

from archive_firmware import FULL_BIN, verify_archive

IMAGES = ("blobby-cover.png", "blobby-gestures.png", "blobby-needs.png", "blobby-closet.png",
          "blobby-earn-learn.png")


def listing_copy(readme: Path) -> tuple[str, str]:
    # The README may open with an HTML hero image before the description paragraph.
    listing = re.search(r"^# ([^\n]+)\n\n(?:<p\b.*?</p>\n\n)?(.+?)\n\n", readme.read_text(encoding="utf-8"),
                        re.M | re.S)
    if not listing:
        raise ValueError(f"{readme} must start with an app heading and description paragraph")
    title, description = listing.groups()
    return title, " ".join(description.splitlines())


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    build = root / "build"
    firmware = build / "blobby-full.bin"
    firmware_bytes = firmware.read_bytes()
    digest = hashlib.sha256(firmware_bytes).hexdigest()
    manifest = verify_archive(build / "firmware" / digest)
    if manifest["files"][FULL_BIN]["sha256"] != digest:
        raise SystemExit("Blobby firmware does not match its verified archive")

    images = root / "assets" / "images" / "blobby" / "listing"
    members = {name: (images / name).read_bytes() for name in IMAGES}
    # English copy comes from the README; the China site also gets Chinese store copy.
    copy = root / "docs" / "development" / "release" / "blobby"
    for name in ("how-to-play.en.txt", "how-to-play.zh.txt", "title.zh.txt", "description.zh.txt"):
        members[name] = (copy / name).read_bytes()
    title, description = listing_copy(root / "README.md")
    members["title.en.txt"] = title.encode("utf-8")
    members["description.en.txt"] = description.encode("utf-8")
    package = build / "blobby-preview.zip"
    with zipfile.ZipFile(package, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr(firmware.name, firmware_bytes)
        for name, content in members.items():
            bundle.writestr(name, content)
    print(f"Preview package: {package} (firmware SHA-256: {digest})")


if __name__ == "__main__":
    main()
