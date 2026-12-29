# SPDX-License-Identifier: GPL-3.0-or-later
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import build_ios


class SideloadTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = Path(folder.name) / "OpenRAC.app"
        self.app.mkdir()
        (self.app / "Info.plist").write_bytes(b"test")
        binary = self.app / "OpenRAC"
        binary.write_bytes(b"test")
        binary.chmod(0o755)
        os.utime(binary, (0, 0))

    def test_payload_preserves_executable_and_excludes_siblings(self):
        (self.app.parent / "private.iso").touch()
        with zipfile.ZipFile(build_ios.unsigned_ipa(self.app)) as archive:
            self.assertEqual(archive.namelist(), ["Payload/OpenRAC.app/Info.plist", "Payload/OpenRAC.app/OpenRAC"])
            self.assertTrue(archive.getinfo("Payload/OpenRAC.app/OpenRAC").external_attr >> 16 & 0o111)
            self.assertIsNone(archive.testzip())

    def test_no_private_files(self):
        for name in ("disc.ISO", "SCUS_971.99", "embedded.mobileprovision", "_CodeSignature", "card.ps2"):
            with self.subTest(name=name):
                file = self.app / name
                file.touch()
                with self.assertRaises(ValueError):
                    build_ios.unsigned_ipa(self.app)
                file.unlink()

    def test_build_resets_cached_disc_and_uses_shared_art(self):
        build = self.app.parent
        (build / "MoltenVK").touch()
        args = ["build_ios.py", "--build-dir", str(build), "--moltenvk", str(build),
                "--python-xcframework", str(build), "--launcher-library", str(build / "MoltenVK"),
                "--skip-launcher-build"]
        with patch("sys.argv", args), patch("shutil.which", return_value="tool"), patch("subprocess.run") as run:
            build_ios.main()
        configure = run.call_args_list[0].args[0]
        self.assertIn("-DOPENRAC_RAC1_NTSC_RETAIL_IMAGE=", configure)
        self.assertIn("-DOPENRAC_IOS_STORE_ARTWORK=OFF", configure)
