#!/usr/bin/env python3
"""Live test of bin/eviltwin against a made-up window that sits far off every display.

Needs macOS and a running cua-driver daemon (stack/cursor/setup-cua.sh). It never
touches any other window.  Run:  python3 tests/test_eviltwin_live.py
"""

import json
import os
import pathlib
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLI = ROOT / "bin" / "eviltwin"
WINDOW_M = ROOT / "stack" / "cursor" / "check" / "window.m"
APP = "EvilTwinLive"
LIFE = 240


def build_window(folder: pathlib.Path) -> subprocess.Popen:
    bundle = folder / f"{APP}.app" / "Contents"
    (bundle / "MacOS").mkdir(parents=True)
    subprocess.run(["clang", "-framework", "Cocoa", "-fobjc-arc", "-o", str(bundle / "MacOS" / "window"),
                    str(WINDOW_M)], check=True)
    (bundle / "Info.plist").write_bytes(plistlib.dumps({
        "CFBundleIdentifier": "dev.midnightdev.eviltwin-live", "CFBundleName": APP,
        "CFBundleExecutable": "window", "CFBundlePackageType": "APPL", "LSUIElement": True}))
    return subprocess.Popen([str(bundle / "MacOS" / "window"), str(LIFE), "5", "2"])


class LiveTest(unittest.TestCase):
    tmp: pathlib.Path
    window: subprocess.Popen
    env: dict

    @classmethod
    def setUpClass(cls):
        if sys.platform != "darwin" or not shutil.which("clang"):
            raise unittest.SkipTest("needs macOS + clang")
        cls.tmp = pathlib.Path(tempfile.mkdtemp(prefix="eviltwin-live-"))
        cls.window = build_window(cls.tmp)
        (cls.tmp / "recipes").mkdir()
        cls.env = dict(os.environ, EVILTWIN_STATE=str(cls.tmp / "state"), EVILTWIN_RECIPES=str(cls.tmp / "recipes"))
        # wait for the window to appear
        for _ in range(60):
            if cls.windows():
                break
            time.sleep(0.25)
        else:
            raise AssertionError("the test window never appeared")

    @classmethod
    def tearDownClass(cls):
        cls.window.terminate()
        cls.window.wait(10)

    @classmethod
    def cli(cls, *args, timeout=180):
        return subprocess.run([sys.executable, str(CLI), *args], capture_output=True, text=True,
                              timeout=timeout, env=cls.env)

    @classmethod
    def windows(cls):
        out = cls.cli("windows", "--app", APP, "--all", "--json", timeout=60)
        try:
            return json.loads(out.stdout)
        except json.JSONDecodeError:
            return []

    def see_text(self) -> str:
        out = self.cli("see", "--app", APP, "--json")
        self.assertEqual(out.returncode, 0, out.stderr)
        return json.loads(out.stdout).get("tree_markdown", "")

    # ---- the tests, in order of use
    def test_01_doctor(self):
        out = self.cli("doctor", "--json", timeout=60)
        checks = {c["name"]: c["status"] for c in json.loads(out.stdout)}
        self.assertEqual(checks.get("cua-driver"), "pass", out.stdout)
        self.assertIn("Evil Twin cursor theme", checks)

    def test_02_windows_and_see(self):
        rows = self.windows()
        self.assertTrue(rows, "window list is empty")
        self.assertEqual(rows[0]["pid"], self.window.pid)
        out = self.cli("see", "--app", APP, "--json")
        state = json.loads(out.stdout)
        self.assertIn("Pressed 0", state["tree_markdown"])
        self.assertGreater(state["total_element_count"], 5)

    def test_03_click_by_name(self):
        out = self.cli("click", "--app", APP, "--text", "Send", "--role", "AXButton")
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("Pressed 1", self.see_text())

    def test_04_exact_name_beats_substring(self):
        out = self.cli("click", "--app", APP, "--text", "send")  # no role; "Don't send" also contains "send"
        self.assertEqual(out.returncode, 0, out.stderr)
        self.assertIn("Pressed 2", self.see_text())

    def test_05_missing_element_fails_loudly(self):
        out = self.cli("click", "--app", APP, "--text", "No such button", "--role", "AXButton")
        self.assertEqual(out.returncode, 1)
        self.assertIn("no AXButton", out.stderr)

    def test_06_run_recipe_and_transcript(self):
        recipe = {"name": "live", "title": "Live recipe", "target": {"app": APP},
                  "vars": {"who": "world"}, "steps": [
                      {"click": {"role": "AXButton", "name": "Send"}, "expect": [{"text": "Pressed 3"}]},
                      {"click": {"name": "Change the bottom"}, "expect": [{"text": "Bottom 1"}]},
                      {"wait": {"seconds": 0.2}},
                      {"log": "hello {{who}}"}]}
        (self.tmp / "recipes" / "live.json").write_text(json.dumps(recipe))
        out = self.cli("run", "live", "--var", "who=test", "--json")
        self.assertEqual(out.returncode, 0, out.stderr + out.stdout)
        record = json.loads(out.stdout)
        self.assertTrue(record["ok"])
        self.assertEqual(len(record["steps"]), 4)
        self.assertTrue(all(s["ok"] for s in record["steps"]))
        self.assertIn("hello test", record["steps"][-1]["message"])
        self.assertTrue(pathlib.Path(record["path"]).is_file())
        self.assertIn("Bottom 1", self.see_text())

    def test_07_failing_recipe_exits_1(self):
        recipe = {"name": "bad", "target": {"app": APP},
                  "steps": [{"click": {"role": "AXButton", "name": "Send"}, "expect": [{"text": "Pressed 99"}]}]}
        (self.tmp / "recipes" / "bad.json").write_text(json.dumps(recipe))
        out = self.cli("run", "bad", "--json")
        self.assertEqual(out.returncode, 1)
        record = json.loads(out.stdout)
        self.assertFalse(record["ok"])
        self.assertFalse(record["steps"][0]["ok"])

    def test_08_missing_var_is_explained(self):
        recipe = {"name": "var", "target": {"app": APP}, "steps": [{"log": "{{nope}}"}]}
        (self.tmp / "recipes" / "var.json").write_text(json.dumps(recipe))
        out = self.cli("run", "var")
        self.assertEqual(out.returncode, 1)
        self.assertIn("--var nope", out.stderr)

    def test_09_console(self):
        (self.tmp / "recipes" / "console.json").write_text(json.dumps(
            {"name": "console", "title": "Console recipe", "target": {"app": APP},
             "steps": [{"click": {"role": "AXButton", "name": "Send"}}, {"log": "hello {{who}}"}]}))
        proc = subprocess.Popen([sys.executable, str(CLI), "serve", "--port", "0", "--token", "t0k"],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=self.env)
        try:
            line = proc.stdout.readline()
            match = re.search(r"(http://127\.0\.0\.1:\d+/\?token=t0k)", line)
            self.assertTrue(match, f"no console URL in {line!r}")
            base = match.group(1)
            page = urllib.request.urlopen(base, timeout=5).read().decode()
            self.assertIn("Evil Twin Console", page)
            api = base.split("/?")[0]
            state = json.loads(urllib.request.urlopen(f"{api}/api/state?token=t0k", timeout=10).read())
            self.assertTrue(state["ok"])
            self.assertTrue(any(w["app_name"] == APP for w in state["windows"]), state["windows"])
            self.assertTrue(any(r["name"] == "console" for r in state["recipes"]), state["recipes"])
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(f"{api}/api/state", timeout=5)
            self.assertEqual(ctx.exception.code, 401)
            req = urllib.request.Request(f"{api}/api/run?token=t0k", method="POST",
                                         data=json.dumps({"recipe": "console", "vars": {"who": "console"}}).encode(),
                                         headers={"Content-Type": "application/json"})
            run = json.loads(urllib.request.urlopen(req, timeout=10).read())
            for _ in range(60):
                run = json.loads(urllib.request.urlopen(f"{api}/api/run?id={run['id']}&token=t0k", timeout=10).read())
                if not run["running"]:
                    break
                time.sleep(0.5)
            self.assertFalse(run["running"], "console run never finished")
            self.assertTrue(run["ok"], run)
            self.assertIn("hello console", run["steps"][-1]["message"])
            pid, wid = self.window.pid, self.windows()[0]["window_id"]
            png = urllib.request.urlopen(f"{api}/api/shot?pid={pid}&window_id={wid}&token=t0k", timeout=60).read()
            self.assertTrue(png.startswith(b"\x89PNG"), png[:40])
        finally:
            proc.terminate()
            proc.wait(10)


if __name__ == "__main__":
    unittest.main(verbosity=2)
