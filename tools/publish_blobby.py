#!/usr/bin/env python3
"""Publish or update Blobby on the FoloToy community sites.

Runs on the creator's machine after `publisher.py authorize --code-stdin
--profile cn` with an official one-time China grant that has overseas sync.
China (`cn`, Chinese store copy) goes first; its success issues the synced
Global (`com`) credential, then the English listing follows. While
PROJECT_IDS are unset, a create grant makes the first listings; once they are
recorded below, an update grant for China project PROJECT_IDS["cn"] updates
both. Each site is previewed and checked before one upload. Credentials never
enter this repo.
"""

import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

CN_URL = "https://ai-passport.folotoy.cn"
COMPATIBILITY = "standard"
PROJECT_IDS = {"cn": 3829, "com": 425}
IMAGES = ("blobby-gestures.png", "blobby-needs.png", "blobby-closet.png", "blobby-earn-learn.png")
DEFAULT_PUBLISHER = (
    Path.home() / ".copilot" / "skills" / "folotoy-ai-passport-publisher" / "scripts" / "publisher.py"
)


def submit_args(profile: str, files: Path, changelog: bool) -> list[str]:
    def text(name: str) -> str:
        return (files / name).read_text(encoding="utf-8").strip()

    locales = ("zh", "en") if profile == "cn" else ("en",)
    args = [
        "submit", "--profile", profile, "--source-locale", locales[0],
        "--device-compatibility", COMPATIBILITY,
        "--firmware", "blobby-full.bin", "--cover", "blobby-cover.png",
    ]
    for image in IMAGES:
        args += ["--image", image]
    if PROJECT_IDS[profile] is not None:
        args += ["--project-id", str(PROJECT_IDS[profile])]
    if profile == "cn" and PROJECT_IDS["com"] is not None:
        args += ["--us-project-id", str(PROJECT_IDS["com"])]
    for lang in locales:
        args += [
            f"--title-{lang}", text(f"title.{lang}.txt"),
            f"--description-{lang}", text(f"description.{lang}.txt"),
            f"--instructions-{lang}-file", f"how-to-play.{lang}.txt",
        ]
        if changelog:
            args += [f"--changelog-{lang}-file", f"changelog.{lang}.txt"]
    return args


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--package", type=Path, default=Path("build/blobby-preview.zip"))
    parser.add_argument("--publisher", type=Path, default=DEFAULT_PUBLISHER)
    parser.add_argument("--changelog-zh-file", type=Path, help="Chinese release notes; required for updates")
    parser.add_argument("--changelog-en-file", type=Path, help="English release notes; required for updates")
    parser.add_argument("--dry-run", action="store_true", help="Preview both sites without uploading")
    opts = parser.parse_args()
    updating = PROJECT_IDS["cn"] is not None
    notes = (opts.changelog_zh_file, opts.changelog_en_file)
    if updating != all(notes) or any(notes) != all(notes):
        parser.error("pass both release-notes files for an update, and none for the first listing")
    publisher_path = opts.publisher.resolve(strict=True)
    env = {**os.environ, "FOLOTOY_AI_PASSPORT_URL": CN_URL, "PYTHONUTF8": "1"}

    def publisher(args: list[str], cwd: Path) -> dict:
        run = subprocess.run([sys.executable, "-B", str(publisher_path), *args],
                             cwd=cwd, env=env, capture_output=True, encoding="utf-8")
        if run.returncode:
            raise SystemExit(f"publisher {args[0]} failed (exit {run.returncode}); "
                             "check the official publisher and project status before retrying")
        return json.loads(run.stdout)

    with tempfile.TemporaryDirectory(prefix="blobby-publish-") as temp:
        files = Path(temp)
        with zipfile.ZipFile(opts.package) as package:
            package.extractall(files)
        if updating:
            for lang, path in zip(("zh", "en"), notes):
                (files / f"changelog.{lang}.txt").write_bytes(path.read_bytes())

        submissions = {}
        for profile, project_id in PROJECT_IDS.items():
            args = submit_args(profile, files, updating)
            preview = publisher(args, files)["preview"]
            if preview.get("projectId") != project_id:
                raise SystemExit(f"{profile}: preview targeted {preview.get('projectId')}, expected {project_id}")
            fields = preview["fields"]
            if fields["device_compatibility"] != COMPATIBILITY:
                raise SystemExit(f"{profile}: preview compatibility is {fields['device_compatibility']}")
            print(f"{profile}: preview PASS ({fields['source_locale']}, {COMPATIBILITY})")
            submissions[profile] = args
        if opts.dry_run:
            return 0

        grant = publisher(["profiles"], files)["profiles"].get("cn") or {}
        scope = "update_once" if updating else "create_once"
        if (not grant.get("valid") or grant.get("scope") != scope or grant.get("projectId") != PROJECT_IDS["cn"]
                or not (grant.get("crossSiteSync") or {}).get("enabled")):
            target = f"an update for China project {PROJECT_IDS['cn']}" if updating else "an unused create grant"
            raise SystemExit(f"Authorize profile cn with {target} and overseas sync")

        for profile, args in submissions.items():
            result = publisher([*args, "--auto"], files)
            print(f"{profile}: project {result['projectId']}, revision {result['revisionId']}, "
                  f"status {result['status']}")
            if profile == "cn":
                sync = result.get("crossSiteSync") or {}
                if not sync.get("ok") or (updating and (sync.get("scope") != "update_once"
                                                        or sync.get("projectId") != PROJECT_IDS["com"])):
                    raise SystemExit("China submitted, but the Global grant was not confirmed. "
                                     "Check projects before retrying; no Global upload was sent.")
        if not updating:
            print(f"Record both project IDs in PROJECT_IDS in {Path(__file__).name} for future updates.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
