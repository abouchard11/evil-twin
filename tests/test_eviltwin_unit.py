#!/usr/bin/env python3
"""Unit tests for bin/eviltwin that need no driver — run anywhere (CI included)."""

import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import unittest
from importlib.machinery import SourceFileLoader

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


if __name__ == "__main__":
    unittest.main(verbosity=2)
