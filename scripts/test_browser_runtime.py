import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from release_evidence import chromium_args, open_chromium


class BrowserRuntime(unittest.TestCase):
    def setUp(self):
        self.engine = Mock()
        self.engine.name = "chromium"

    @patch.dict(os.environ, {"SOONAMI_TEST_PROFILE": "", "SOONAMI_METAL": "0", "CHROME": ""})
    def test_portable_defaults(self):
        args = chromium_args(["--use-angle=swiftshader"])
        open_chromium(self.engine, args=args)
        self.engine.launch.assert_called_once_with(args=["--use-angle=swiftshader"])

    @patch.dict(os.environ, {"SOONAMI_METAL": "1"})
    def test_single_process_only_for_single_page(self):
        self.assertIn("--use-angle=metal", chromium_args([]))
        self.assertNotIn("--single-process", chromium_args([]))
        self.assertIn("--single-process", chromium_args([], single_page=True))

    @patch.dict(os.environ, {"SOONAMI_TEST_PROFILE": "", "CHROME": "/installed/shell"})
    def test_existing_shell_is_headless_chromium_only(self):
        open_chromium(self.engine)
        self.engine.launch.assert_called_once_with(executable_path="/installed/shell")
        open_chromium(self.engine, executable_path="/custom")
        self.engine.launch.assert_called_with(executable_path="/custom")
        open_chromium(self.engine, headless=False)
        self.engine.launch.assert_called_with(headless=False)
        self.engine.name = "webkit"
        open_chromium(self.engine)
        self.engine.launch.assert_called_with()

    def test_loopback_only(self):
        with TemporaryDirectory() as folder, patch.dict(os.environ, {"SOONAMI_TEST_PROFILE": folder}):
            file = Path(folder) / "DevToolsActivePort"
            file.write_text("1234\n/devtools/browser/abc-123")
            open_chromium(self.engine)
            self.engine.connect_over_cdp.assert_called_once_with("ws://127.0.0.1:1234/devtools/browser/abc-123")
            file.write_text("1234\n//example.org")
            with self.assertRaises(ValueError):
                open_chromium(self.engine)
            self.engine.launch.assert_not_called()

    @patch.dict(os.environ, {"SOONAMI_TEST_PROFILE": "/missing"})
    def test_other_engines_and_headed_checks_use_their_own_browser(self):
        open_chromium(self.engine, headless=False)
        self.engine.name = "webkit"
        open_chromium(self.engine)
        self.assertEqual(self.engine.launch.call_count, 2)
        self.engine.connect_over_cdp.assert_not_called()
