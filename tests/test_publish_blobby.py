#!/usr/bin/env python3
"""Test the Blobby community publishing helper without making network calls."""

from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import publish_blobby  # noqa: E402

LISTED = {"cn": 3900, "com": 500}


class PublishBlobbyTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.files = Path(self.temp.name)
        for lang in ("zh", "en"):
            for field in ("title", "description"):
                (self.files / f"{field}.{lang}.txt").write_text(f"{field}-{lang}\n", encoding="utf-8")
        self.package = self.files / "preview.zip"
        with ZipFile(self.package, "w") as archive:
            for path in self.files.glob("*.txt"):
                archive.write(path, path.name)

    def tearDown(self):
        self.temp.cleanup()

    def value(self, args, flag):
        return args[args.index(flag) + 1]

    def test_first_listing_sends_chinese_store_copy_then_english(self):
        with patch.dict(publish_blobby.PROJECT_IDS, {"cn": None, "com": None}):
            cn = publish_blobby.submit_args("cn", self.files, False)
            com = publish_blobby.submit_args("com", self.files, False)
        self.assertEqual(self.value(cn, "--source-locale"), "zh")
        self.assertEqual(self.value(cn, "--title-zh"), "title-zh")
        self.assertEqual(self.value(com, "--source-locale"), "en")
        self.assertFalse(any(arg.endswith(("-zh", "-zh-file")) for arg in com))
        for args in (cn, com):
            self.assertEqual(self.value(args, "--device-compatibility"), "standard")
            self.assertEqual(args.count("--image"), 4)
            self.assertNotIn("--project-id", args)
            self.assertFalse(any("changelog" in arg for arg in args))

    def test_updates_target_recorded_plays(self):
        with patch.dict(publish_blobby.PROJECT_IDS, LISTED):
            cn = publish_blobby.submit_args("cn", self.files, True)
            com = publish_blobby.submit_args("com", self.files, True)
        self.assertEqual(self.value(cn, "--project-id"), "3900")
        self.assertEqual(self.value(cn, "--us-project-id"), "500")
        self.assertEqual(self.value(com, "--project-id"), "500")
        self.assertEqual(self.value(com, "--changelog-en-file"), "changelog.en.txt")

    def run_main(self, ids, grant, synced, extra=()):
        uploads = []

        def publisher(command, **_):
            if "profiles" in command:
                result = {"profiles": {"cn": grant}}
            elif "--auto" in command:
                uploads.append(self.value(command, "--profile"))
                result = {"projectId": 1, "revisionId": 1, "status": "pending", "crossSiteSync": synced}
            else:
                pid = int(self.value(command, "--project-id")) if "--project-id" in command else None
                result = {"preview": {"projectId": pid, "fields": {
                    "device_compatibility": "standard", "source_locale": self.value(command, "--source-locale")}}}
            return subprocess.CompletedProcess(command, 0, stdout=json.dumps(result))

        argv = ["publish_blobby.py", "--package", str(self.package), "--publisher", __file__, *extra]
        with patch.dict(publish_blobby.PROJECT_IDS, ids), patch.object(sys, "argv", argv), \
                patch.object(subprocess, "run", side_effect=publisher), redirect_stdout(StringIO()), \
                patch("sys.stderr", StringIO()):
            try:
                code = publish_blobby.main()
            except SystemExit as stop:
                code = stop.code
        return code, uploads

    def test_upload_requires_a_matching_grant_and_confirmed_sync(self):
        notes = self.files / "notes.txt"
        notes.write_text("Fixes\n", encoding="utf-8")
        update = ("--changelog-zh-file", str(notes), "--changelog-en-file", str(notes))
        new = {"cn": None, "com": None}
        sync = {"enabled": True}
        create = {"valid": True, "scope": "create_once", "projectId": None, "crossSiteSync": sync}
        upd = {"valid": True, "scope": "update_once", "projectId": 3900, "crossSiteSync": sync}
        synced_update = {"ok": True, "scope": "update_once", "projectId": 500}
        for ids, grant, synced, extra, expected in (
            (new, create, {"ok": True}, (), ["cn", "com"]),
            (new, create, {"ok": False}, (), ["cn"]),
            (new, {**create, "projectId": 403}, {"ok": True}, (), []),
            (new, {**create, "crossSiteSync": None}, {"ok": True}, (), []),
            (new, create, {"ok": True}, update, []),
            (LISTED, upd, synced_update, (), []),
            (LISTED, create, synced_update, update, []),
            (LISTED, upd, {**synced_update, "projectId": 501}, update, ["cn"]),
            (LISTED, upd, synced_update, update, ["cn", "com"]),
        ):
            with self.subTest(ids=ids, grant=grant, synced=synced, update=bool(extra)):
                code, uploads = self.run_main(ids, grant, synced, extra)
                self.assertEqual(uploads, expected)
                self.assertEqual(code == 0, expected == ["cn", "com"])


if __name__ == "__main__":
    unittest.main()
