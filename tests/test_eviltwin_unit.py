#!/usr/bin/env python3
"""Unit tests for bin/eviltwin that need no driver — run anywhere (CI included)."""

import argparse
from contextlib import redirect_stdout, redirect_stderr
import importlib.util
import io
import json
import os
import pathlib
import plistlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from importlib.machinery import SourceFileLoader
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parent.parent
CLI = ROOT / "bin" / "eviltwin"
spec = importlib.util.spec_from_loader("eviltwin", SourceFileLoader("eviltwin", str(CLI)))
eviltwin = importlib.util.module_from_spec(spec)
sys.modules["eviltwin"] = eviltwin
spec.loader.exec_module(eviltwin)


class RenderTest(unittest.TestCase):
    def test_fills_vars_in_strings_lists_dicts(self):
        out = eviltwin.render({"a": "hi {{who}}", "b": ["{{n}}", {"c": "{{who}}!"}], "d": 5},
                              {"who": "Ada", "n": 2})
        self.assertEqual(out, {"a": "hi Ada", "b": ["2", {"c": "Ada!"}], "d": 5})

    def test_env_var(self):
        os.environ["EVILTWIN_TEST_VALUE"] = "s3cret"
        self.assertEqual(eviltwin.render("{{env:EVILTWIN_TEST_VALUE}}", {}), "s3cret")

    def test_missing_var_names_it(self):
        with self.assertRaises(eviltwin.EviltwinError) as ctx:
            eviltwin.render("{{nope}}", {})
        self.assertIn("nope", str(ctx.exception))


SAMPLE_TREE = (
    '- [0] AXWindow "EvilTwin Check" [actions=[raise]]\n'
    '  - AXStaticText = "The quick brown fox 4821"\n'
    '  - AXStaticText = "Pressed 0"\n'
    '  - [1] AXButton "Don\'t send" [actions=[press]]\n'
    '  - [2] AXButton "Send" [actions=[press]]\n'
    '  - [3] AXButton "Does nothing" [actions=[press]]\n'
)


class RowsTest(unittest.TestCase):
    def test_markdown_rows_become_elements_with_tokens(self):
        rows = eviltwin.rows_from_state({"snapshot_id": "s00000001", "tree_markdown": SAMPLE_TREE})
        buttons = [r for r in rows if r["role"] == "AXButton"]
        self.assertEqual([b["label"] for b in buttons], ["Don't send", "Send", "Does nothing"])
        self.assertEqual(buttons[1]["element_token"], "s00000001:2")
        texts = [r for r in rows if r["role"] == "AXStaticText"]
        self.assertIn("Pressed 0", [t["label"] for t in texts])

    def test_elements_format_is_used_when_present(self):
        state = {"elements": [{"role": "AXButton", "label": "Send", "element_token": "s1:2"},
                              {"role": "AXStaticText", "label": "no token"}]}
        rows = eviltwin.rows_from_state(state)
        self.assertEqual(len(rows), 1)

    def test_role_forms_normalise_and_exact_names_win(self):
        rows = eviltwin.rows_from_state({"snapshot_id": "s00000001", "tree_markdown": SAMPLE_TREE})
        self.assertEqual(eviltwin.matching_rows(rows, role="button", name="Send")[0]["label"], "Send")
        self.assertEqual(eviltwin.matching_rows(rows, role="AXButton", name="send")[0]["label"], "Send")
        self.assertEqual(len(eviltwin.matching_rows(rows, role="AXButton", name="send")), 2)
        self.assertEqual(eviltwin.matching_rows(rows, role="AXCheckBox", name="Send"), [])
        self.assertEqual(len(eviltwin.matching_rows(rows, name="Send")), 2)


class CompileTest(unittest.TestCase):
    def test_step_forms(self):
        recipe = {"steps": [
            {"click": {"role": "AXButton", "name": "Send"}, "expect": [{"text": "Pressed {{n}}"}], "note": "x"},
            {"tool": "press_key", "args": {"key": "return"}},
            {"wait": {"seconds": 1}},
            {"log": "hello {{who}}"},
            {"expect": [{"text": "Saved"}]},
        ]}
        items = eviltwin.compile_steps(recipe, {"n": 1, "who": "Ada"})
        self.assertEqual(items[0][0], "driver")
        self.assertEqual(items[0][1]["args"], {"role": "AXButton", "name": "Send"})
        self.assertEqual(items[0][1]["expect"], [{"text": "Pressed 1"}])
        self.assertNotIn("note", items[0][1])
        self.assertEqual(items[1][1]["args"], {"key": "return"})
        self.assertEqual(items[2], ("engine", ("wait", {"seconds": 1}, {}, False)))
        self.assertEqual(items[3][1][0], "log")
        self.assertEqual(items[4][1], {"expect": [{"text": "Saved"}]})

    def test_rejects_empty_or_double_action_steps(self):
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.compile_steps({"steps": [{}]}, {})
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.compile_steps({"steps": [{"click": {"name": "A"}, "press_key": {"key": "return"}}]}, {})

    def test_bundled_recipes_parse(self):
        for path in eviltwin.recipe_paths():
            recipe = json.loads(path.read_text())
            items = eviltwin.compile_steps(recipe, dict(recipe.get("vars") or {}))
            self.assertTrue(items, path.name)
            self.assertIn("name", recipe)

    def test_load_by_name_and_path(self):
        recipe, path = eviltwin.load_recipe("recaptcha-demo")
        self.assertEqual(path.name, "recaptcha-demo.json")
        self.assertIn("captcha", recipe["steps"][0])
        with tempfile.TemporaryDirectory() as tmp:
            p = pathlib.Path(tmp) / "mine.json"
            p.write_text(json.dumps({"name": "mine", "steps": [{"log": "hi"}]}))
            self.assertEqual(eviltwin.load_recipe(str(p))[0]["name"], "mine")
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.load_recipe("no-such-recipe")


class LabelTest(unittest.TestCase):
    def test_step_labels_are_human(self):
        self.assertEqual(eviltwin.step_label({"tool": "click", "args": {"role": "AXButton", "name": "Send"}}),
                         'click AXButton "Send"')
        self.assertEqual(eviltwin.step_label({"tool": "type_text", "args": {"text": "hi"}}), 'type_text "hi"')
        self.assertIn("click", eviltwin.step_label({"tool": "click", "args": {"x": 1, "y": 2}}))


class ScheduleTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = eviltwin.SCHEDULE_DIR, eviltwin.LOG_DIR
        eviltwin.SCHEDULE_DIR = pathlib.Path(self.tmp.name) / "LaunchAgents"
        eviltwin.LOG_DIR = pathlib.Path(self.tmp.name) / "Logs"

    def tearDown(self):
        eviltwin.SCHEDULE_DIR, eviltwin.LOG_DIR = self.old
        self.tmp.cleanup()

    def test_daily_plist(self):
        path, plist = eviltwin.schedule_plist("morning-leads", "daily", ["08:30"], None, [], ["x=1"], quiet=True)
        self.assertEqual(plist["Label"], "dev.midnightdev.eviltwin.morning-leads")
        self.assertEqual(path.name, "dev.midnightdev.eviltwin.morning-leads.plist")
        self.assertEqual(plist["StartCalendarInterval"], [{"Hour": 8, "Minute": 30}])
        argv = plist["ProgramArguments"]
        self.assertEqual(argv[argv.index("run") + 1], "daily")
        self.assertIn("--var", argv)
        self.assertIn("x=1", argv)
        self.assertEqual(plist["WorkingDirectory"], str(eviltwin.ROOT))
        self.assertEqual(eviltwin.describe_schedule(plist), "daily at 08:30")

    def test_weekdays_and_intervals(self):
        _, plist = eviltwin.schedule_plist("wk", "recaptcha-demo", ["09:00"], None, ["mon", "wed"], [], True)
        self.assertEqual(plist["StartCalendarInterval"],
                         [{"Hour": 9, "Minute": 0, "Weekday": 1}, {"Hour": 9, "Minute": 0, "Weekday": 3}])
        self.assertEqual(eviltwin.describe_schedule(plist), "at mon 09:00, wed 09:00")
        # the documented example: one flag with commas
        _, plist = eviltwin.schedule_plist("wk3", "recaptcha-demo", ["09:00"], None, ["mon,wed,fri"], [], True)
        self.assertEqual([e["Weekday"] for e in plist["StartCalendarInterval"]], [1, 3, 5])
        self.assertEqual(eviltwin.schedule_plist("ev", "r", [], "2h", [], [], True)[1]["StartInterval"], 7200)
        self.assertEqual(eviltwin.schedule_plist("ev2", "r", [], "30m", [], [], True)[1]["StartInterval"], 1800)
        self.assertEqual(eviltwin.describe_schedule({"StartInterval": 900}), "every 900 s")

    def test_bad_times_are_explained(self):
        for kwargs in ({}, {"at": ["25:00"]}, {"every": "soon"}, {"at": ["08:00"], "days": ["funday"]},
                       {"at": ["08:00"], "every": "2h"}, {"days": ["mon"]}):
            args = {"at": [], "every": None, "days": []}
            args.update(kwargs)
            with self.assertRaises(eviltwin.EviltwinError):
                eviltwin.schedule_plist("x", "r", args["at"], args["every"], args["days"], [], True)

    @patch.object(eviltwin, "launchctl")
    def test_add_list_remove(self, launchctl):
        launchctl.return_value.returncode = 1
        ns = argparse.Namespace(action="add", name="t", recipe="recaptcha-demo", at=["08:00"], days=None, every=None,
                                var=None, no_load=True)
        self.assertEqual(eviltwin.cmd_schedule(ns), 0)
        path = eviltwin.SCHEDULE_DIR / "dev.midnightdev.eviltwin.t.plist"
        self.assertTrue(path.is_file())
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        listing = argparse.Namespace(action="list", json=True)
        self.assertEqual(eviltwin.cmd_schedule(listing), 0)
        self.assertEqual(eviltwin.cmd_schedule(argparse.Namespace(action="remove", name="t")), 0)
        self.assertFalse(path.exists())

    def test_add_rejects_a_recipe_that_does_not_exist(self):
        ns = argparse.Namespace(action="add", name="nope", recipe="no-such-recipe", at=["08:00"], days=None,
                                every=None, var=None, no_load=True)
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.cmd_schedule(ns)

    def test_without_launchctl_it_still_writes_and_lists(self):
        """On Linux (CI) there is no launchctl; add/list/remove must still work."""
        real_which = eviltwin.shutil.which
        eviltwin.shutil.which = lambda name: None if name == "launchctl" else real_which(name)
        try:
            self.assertEqual(eviltwin.launchctl("print", "x").returncode, 127)
            ns = argparse.Namespace(action="add", name="ci", recipe="recaptcha-demo", at=["07:00"], days=None,
                                    every=None, var=None, no_load=False)
            self.assertEqual(eviltwin.cmd_schedule(ns), 0)
            listing = argparse.Namespace(action="list", json=True)
            self.assertEqual(eviltwin.cmd_schedule(listing), 0)
            self.assertEqual(eviltwin.cmd_schedule(argparse.Namespace(action="remove", name="ci")), 0)
        finally:
            eviltwin.shutil.which = real_which

    @patch.object(eviltwin, "launchctl")
    def test_harris_repeat_is_the_same_command_on_friday(self, launchctl):
        launchctl.return_value.returncode = 1
        root = pathlib.Path(self.tmp.name).resolve()
        folder = root / "Watch list 1"
        folder.mkdir()
        (folder / "watchlist.csv").write_text("label,subdivision,lot,block,section\nA,Test,1,2,\n")
        script = root / "scripts" / "harris_county.py"
        script.parent.mkdir()
        script.touch()
        manual = ["harris", "--workspace", str(folder)]
        target = [sys.executable, str(script), "--workspace", str(folder)]
        add = ["schedule", "add", "friday", "--harris-workspace", str(folder), "--days", "fri", "--at", "09:00"]
        with patch.object(eviltwin, "ROOT", root), patch.dict(os.environ, {"EVILTWIN_DUMMY": "private"}):
            with patch.object(eviltwin.subprocess, "run") as run:
                run.return_value.returncode = 1
                for flags in (["--demo"], ["--from", "2025-06-01", "--to", "2025-06-30"],
                              ["--sign-in"], ["--pdfs"], []):
                    self.assertEqual(eviltwin.main(manual + flags), 1)
                    run.assert_called_with(target + flags)
            with redirect_stdout(io.StringIO()):
                self.assertEqual(eviltwin.main(add + ["--no-load"]), 0)
            launchctl.assert_not_called()
            path = eviltwin.schedule_id("friday")[2]
            job = plistlib.loads(path.read_bytes())
            self.assertEqual(job["ProgramArguments"], target)
            self.assertEqual(job["StartCalendarInterval"], [{"Hour": 9, "Minute": 0, "Weekday": 5}])
            self.assertFalse(job["RunAtLoad"])
            self.assertEqual(set(job["EnvironmentVariables"]), {"HOME", "PATH"})
            self.assertEqual(job["Umask"], 0o077)
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(eviltwin.main(["schedule", "list", "--json"]), 0)
            self.assertEqual(json.loads(output.getvalue())[0]["recipe"], "Harris County")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(eviltwin.main(add + ["--no-load", "--pdfs"]), 0)
            job = plistlib.loads(path.read_bytes())
            self.assertEqual(job["ProgramArguments"], [*target, "--pdfs"])
            self.assertEqual(set(job["EnvironmentVariables"]), {"HOME", "PATH"})
            with redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    eviltwin.main(add + ["--sign-in"])
                self.assertEqual(eviltwin.main(["schedule", "add", "friday", "--recipe", "recaptcha-demo",
                                                 "--at", "09:00", "--pdfs"]), 1)
                self.assertEqual(eviltwin.main(add + ["--var", "input=invalid"]), 1)
                (folder / "watchlist.csv").unlink()
                self.assertEqual(eviltwin.main(add), 1)
            self.assertEqual(job, plistlib.loads(path.read_bytes()))
            with redirect_stdout(io.StringIO()):
                self.assertEqual(eviltwin.main(["schedule", "remove", "friday"]), 0)
            self.assertFalse(path.exists())


class ContinueOnErrorTest(unittest.TestCase):
    """A failed run must stay failed, and the flag must keep going — across engine steps and batches."""

    def fake(self, recipe, batch_result=(False, True)):
        runner = eviltwin.Runner(recipe, {}, quiet=True)
        runner.win = {"pid": 1, "window_id": 2, "app_name": "T", "title": "t"}
        runner.resolve = lambda quiet=False: runner.win
        calls = []

        def run_batch(steps, final=False):
            calls.append("batch")
            runner.out({"n": 1, "step": "click", "ok": batch_result[0], "message": "" if batch_result[0] else "failed"})
            return batch_result

        def engine(tool, args, extra, idx):
            calls.append(tool)
            runner.out({"n": 1, "step": tool, "ok": tool != "shell", "message": ""})
            return tool != "shell"

        runner.run_batch, runner.engine = run_batch, engine
        return runner, calls

    def test_recipe_continue_on_error_keeps_the_failure_and_goes_on(self):
        runner, calls = self.fake({"steps": [{"click": {"name": "X"}}, {"log": "after"}], "continue_on_error": True})
        record = runner.run()
        self.assertFalse(record["ok"])
        self.assertEqual(calls, ["batch", "log"])

    def test_without_continue_on_error_a_failed_batch_stops(self):
        runner, calls = self.fake({"steps": [{"click": {"name": "X"}}, {"log": "after"}]})
        record = runner.run()
        self.assertFalse(record["ok"])
        self.assertEqual(calls, ["batch"])

    def test_step_level_continue_on_error_runs_the_next_engine_step(self):
        runner, calls = self.fake({"steps": [{"shell": {"run": "exit 1"}, "continue_on_error": True}, {"log": "after"}]})
        record = runner.run()
        self.assertFalse(record["ok"])
        self.assertEqual(calls, ["shell", "log"])

    def test_a_later_success_does_not_turn_a_failure_into_a_pass(self):
        runner, calls = self.fake({"steps": [{"shell": {"run": "exit 1"}}, {"log": "after"}],
                                   "continue_on_error": True})
        record = runner.run()
        self.assertFalse(record["ok"])
        self.assertEqual(calls, ["shell", "log"])


class ReportTest(unittest.TestCase):
    """`eviltwin report` builds the Studio scoreboard from run transcripts, on Armature."""

    NOW = eviltwin.datetime(2026, 12, 31, 18, 0, tzinfo=eviltwin.datetime.now().astimezone().tzinfo)

    def make_run(self, day_offset, ok=True, duration=30, recipe="dental-insurance", title="Verify dental insurance"):
        started = self.NOW - eviltwin.timedelta(days=day_offset)
        finished = started + eviltwin.timedelta(seconds=duration)
        return {"id": f"r-{day_offset}-{ok}-{duration}", "recipe": recipe, "title": title,
                "started": started.strftime("%Y-%m-%dT%H:%M:%S%z"),
                "finished": finished.strftime("%Y-%m-%dT%H:%M:%S%z"),
                "ok": ok, "steps": [{"n": 1, "step": "click", "ok": ok, "message": ""}], "notes": []}

    def test_metrics_checks_per_day_hours_saved_error_rate(self):
        runs = [self.make_run(0, True, 60), self.make_run(1, True, 60), self.make_run(2, False, 60),
                self.make_run(3, True, 120, "county-records", "Pull county deed records")]
        m = eviltwin.report_metrics(runs, days=7, manual_minutes=6.0, now=self.NOW)
        self.assertEqual(m["total"], 4)
        self.assertEqual(m["ok"], 3)
        self.assertEqual(m["failed"], 1)
        self.assertAlmostEqual(m["error_rate"], 25.0)
        self.assertAlmostEqual(m["checks_per_day"], 4 / 7)
        # manual baseline 3 × 360 s = 1080 s; machine time = 300 s
        self.assertAlmostEqual(m["manual_seconds"], 1080.0)
        self.assertAlmostEqual(m["auto_seconds"], 300.0)
        self.assertAlmostEqual(m["saved_seconds"], 780.0)
        self.assertEqual(m["daily_max"], 1)
        self.assertEqual(len(m["daily"]), 7)
        self.assertEqual(sum(b["checks"] for b in m["daily"]), 4)
        self.assertEqual(m["daily"][-1]["checks"], 1)  # today is the last bar
        self.assertEqual(m["recipes"][0]["recipe"], "dental-insurance")  # most runs first
        self.assertEqual(m["recipes"][0]["runs"], 3)
        self.assertAlmostEqual(m["recipes"][0]["error_rate"], 100 / 3)

    def test_runs_outside_the_window_count_in_totals_not_checks_per_day(self):
        runs = [self.make_run(0, True, 30), self.make_run(20, True, 30)]
        m = eviltwin.report_metrics(runs, days=7, now=self.NOW)
        self.assertEqual(m["total"], 2)
        self.assertAlmostEqual(m["checks_per_day"], 1 / 7)
        self.assertEqual(sum(b["checks"] for b in m["daily"]), 1)

    def test_guided_templates_are_excluded_from_time_estimates(self):
        guides = [self.make_run(i, i != 1, 600, name) for i, name in enumerate((
            "dental-insurance-verification", "freight-carrier-onboarding", "county-deed-records"))]
        m = eviltwin.report_metrics(guides + [self.make_run(0, True, 420, "custom")], now=self.NOW)
        self.assertEqual((m["total"], m["ok"], m["auto_seconds"]), (4, 3, 2220.0))
        self.assertEqual((m["manual_seconds"], m["saved_seconds"], m["week_saved_seconds"]),
                         (360.0, -60.0, -60.0))
        by_recipe = {row["recipe"]: row for row in m["recipes"]}
        self.assertEqual(by_recipe["custom"]["saved_seconds"], -60.0)
        self.assertIsNone(by_recipe["county-deed-records"]["saved_seconds"])
        page = eviltwin.render_report(eviltwin.report_metrics(guides, now=self.NOW))
        self.assertIn("No time estimate for guided templates", page)
        self.assertIn("Task outcomes need separate verification", page)
        self.assertNotIn("0.0 h", page)

    def test_empty_transcripts_produce_zeros(self):
        m = eviltwin.report_metrics([], now=self.NOW)
        self.assertEqual((m["total"], m["ok"], m["failed"], m["checks_per_day"]), (0, 0, 0, 0.0))
        self.assertEqual(m["saved_seconds"], 0.0)

    def test_load_runs_skips_broken_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = pathlib.Path(tmp)
            (folder / "good.json").write_text(json.dumps(self.make_run(0)))
            (folder / "bad.json").write_text("{not json")
            rows = eviltwin.load_runs(folder)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["recipe"], "dental-insurance")

    def test_command_writes_an_armature_page_for_a_client(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = pathlib.Path(tmp)
            runs = folder / "runs"
            runs.mkdir()
            for i, ok in enumerate([True, True, False]):
                (runs / f"r{i}.json").write_text(json.dumps(self.make_run(i, ok)))
            out = folder / "nested" / "report.html"
            ns = argparse.Namespace(client="Smile Dental Studio", out=str(out), runs=str(runs), days=7,
                                    manual_minutes=6.0, title=None)
            self.assertEqual(eviltwin.cmd_report(ns), 0)
            page = out.read_text()
            self.assertIn("Prepared for <em>Smile Dental Studio</em>", page)
            self.assertIn("Armature v1.0 — MIT", page)          # kit credit kept
            self.assertIn("Styled with", page)
            self.assertIn('data-accent="tide"', page)
            self.assertIn('class="stats"', page)
            self.assertIn('class="weekchart"', page)
            self.assertEqual(page.count('class="day"'), 7)       # seven bars
            self.assertIn("day__bar--failed", page)
            self.assertIn("error rate", page.lower())
            # favicon + OG/Twitter cards
            self.assertIn('<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,', page)
            self.assertIn('<link rel="apple-touch-icon" sizes="180x180" href="data:image/png;base64,', page)
            self.assertIn('property="og:image" content="https://eviltwin.midnightdev.dev/report/og.png"', page)
            self.assertIn('property="og:image:width" content="1200"', page)
            self.assertIn('property="og:image:height" content="630"', page)
            self.assertIn('name="twitter:card" content="summary_large_image"', page)
            self.assertIn('Scoreboard for Smile Dental Studio', page)
            self.assertNotIn("{", page.split("<title>")[1].split("</title>")[0])

    def test_client_flag_without_a_name_uses_client_and_internal_hides_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = pathlib.Path(tmp)
            runs = folder / "runs"
            runs.mkdir()
            (runs / "one.json").write_text(json.dumps(self.make_run(0, True)))
            out = folder / "c.html"
            eviltwin.cmd_report(argparse.Namespace(client="", out=str(out), runs=str(runs), days=7,
                                                   manual_minutes=6.0, title=None))
            self.assertIn("Prepared for <em>Client</em>", out.read_text())
            eviltwin.cmd_report(argparse.Namespace(client=None, out=str(out), runs=str(runs), days=7,
                                                   manual_minutes=6.0, title=None))
            internal = out.read_text()
            self.assertIn("Studio <em>scoreboard</em>", internal)
            self.assertNotIn("Prepared for", internal)

    def test_empty_folder_renders_an_empty_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = pathlib.Path(tmp) / "report.html"
            eviltwin.cmd_report(argparse.Namespace(client=None, out=str(out), runs=tmp, days=7,
                                                   manual_minutes=6.0, title=None))
            page = out.read_text()
            self.assertIn("No runs recorded yet", page)
            self.assertIn("No workflows have run yet", page)

    def test_bad_flags_are_rejected(self):
        base = {"client": None, "out": "x.html", "runs": "/tmp", "title": None}
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.cmd_report(argparse.Namespace(**{**base, "days": 0, "manual_minutes": 6.0}))
        with self.assertRaises(eviltwin.EviltwinError):
            eviltwin.cmd_report(argparse.Namespace(**{**base, "days": 7, "manual_minutes": -1}))

    def test_og_image_override(self):
        with tempfile.TemporaryDirectory() as tmp:
            runs = pathlib.Path(tmp) / "runs"
            runs.mkdir()
            (runs / "one.json").write_text(json.dumps(self.make_run(0, True)))
            out = pathlib.Path(tmp) / "c.html"
            ns = argparse.Namespace(client="Acme", out=str(out), runs=str(runs), days=7,
                                    manual_minutes=6.0, title=None, og_image="https://cdn.example/og.png")
            self.assertEqual(eviltwin.cmd_report(ns), 0)
            page = out.read_text()
            self.assertIn('property="og:image" content="https://cdn.example/og.png"', page)
            self.assertIn('name="twitter:image" content="https://cdn.example/og.png"', page)

    def test_report_subcommand_is_wired(self):
        args = eviltwin.build_parser().parse_args(["report", "--client", "--out", "r.html"])
        self.assertIs(args.func, eviltwin.cmd_report)
        self.assertEqual((args.client, args.out), ("", "r.html"))
        named = eviltwin.build_parser().parse_args(["report", "--client", "Acme Dental", "--runs", "/x"])
        self.assertEqual((named.client, named.runs), ("Acme Dental", "/x"))
        self.assertIsNone(args.og_image)
        custom = eviltwin.build_parser().parse_args(["report", "--og-image", "https://x/og.png"])
        self.assertEqual(custom.og_image, "https://x/og.png")


class PackRecipeTest(unittest.TestCase):
    """Every Pro pack shipped by the API must compile; its wait/log steps must run here."""

    def runner(self, recipe):
        runner = eviltwin.Runner(recipe, recipe.get("vars") or {}, quiet=True)
        return runner

    def test_wait_accepts_a_bare_number(self):
        runner = self.runner({"name": "t", "steps": [{"wait": 0.25}]})
        with patch.object(eviltwin.time, "sleep") as slept:
            self.assertTrue(runner.engine("wait", 0.25, {}, 1))
            slept.assert_called_once_with(0.25)

    def test_wait_rejects_bad_seconds(self):
        runner = self.runner({"name": "t"})
        with self.assertRaises(eviltwin.EviltwinError):
            runner.engine("wait", {"seconds": "soon"}, {}, 1)
        with self.assertRaises(eviltwin.EviltwinError):
            runner.engine("wait", -1, {}, 1)
        with self.assertRaises(eviltwin.EviltwinError):
            runner.engine("wait", 99999, {}, 1)

    def test_every_shipped_pack_recipe_compiles_and_runs_its_engine_steps(self):
        if not shutil.which("node"):
            self.skipTest("node is needed to read deploy/lib/packs.js")
        code = "import('./deploy/lib/packs.js').then(m => process.stdout.write(JSON.stringify(m.PACKS)))"
        proc = subprocess.run(["node", "-e", code], cwd=str(ROOT), capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        packs = json.loads(proc.stdout)
        self.assertGreaterEqual(len(packs), 3)
        for pack in packs:
            recipe = pack["recipe"]
            items = eviltwin.compile_steps(recipe, recipe.get("vars") or {})
            self.assertTrue(items, pack["id"])
            runner = self.runner(recipe)
            for kind, payload in items:
                if kind != "engine":
                    continue
                tool, args, extra, _keep = payload
                if tool not in ("wait", "log"):
                    continue
                with patch.object(eviltwin.time, "sleep"):
                    self.assertTrue(runner.engine(tool, args, extra, 1), f"{pack['id']} step {tool}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
