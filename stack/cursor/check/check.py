#!/usr/bin/env python3
"""Can an agent read all of a window and see what its presses did? Takes under a minute.

    python3 check.py          through eviltwin_mcp.py, the way an agent uses it
    python3 check.py --bare   cua-driver on its own, to see what eviltwin_mcp.py fixes

It opens a made-up window far off every display and closes it again. It never reads or touches any
other window. ROWS and LEVELS change the window's size. Ends with code 0 only if everything passed.
"""
import json
import os
import pathlib
import plistlib
import re
import signal
import subprocess
import sys
import tempfile
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import eviltwin_mcp  # noqa: E402

ROWS = int(os.environ.get("ROWS", "2100"))
LEVELS = int(os.environ.get("LEVELS", "34"))
BARE = "--bare" in sys.argv
failed = []


def check(name, ok, detail=""):
    print(("PASS  " if ok else "FAIL  ") + name + (f"   ({detail})" if detail else ""), flush=True)
    if not ok:
        failed.append(name)
    return ok


class Agent:
    """Talks to the tools the way Claude Code, Codex and Hermes do. Sees only text, as they do."""

    def __init__(self):
        command = eviltwin_mcp.command() if BARE else [sys.executable, str(HERE.parent / "eviltwin_mcp.py")]
        self.server = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.count = 0
        self.hello = self.ask("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                             "clientInfo": {"name": "eviltwin-check", "version": "1"}})
        if not self.hello:
            sys.exit("FAIL  the driver didn't start. Its own message is above.")
        self.send({"method": "notifications/initialized"})

    def send(self, message):
        self.server.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
        self.server.stdin.flush()

    def start(self, method, params):
        self.count += 1
        self.send({"id": self.count, "method": method, "params": params})

    def ask(self, method, params):
        self.start(method, params)
        for line in self.server.stdout:  # a notification can come before the answer
            message = json.loads(line)
            if message.get("id") == self.count and "method" not in message:
                return message.get("result", {})
        return {}

    def use(self, tool, **arguments):
        result = self.ask("tools/call", {"name": tool, "arguments": arguments})
        self.pictures = any(part["type"] != "text" for part in result.get("content", []))
        self.error = bool(result.get("isError", not result))
        return "\n".join(part.get("text", "") for part in result.get("content", []))

    def close(self):
        self.server.stdin.close()
        return self.server.wait(10)


def open_window(folder):
    app = pathlib.Path(folder) / "EvilTwinCheck.app/Contents"
    (app / "MacOS").mkdir(parents=True)
    subprocess.run(["clang", "-framework", "Cocoa", "-fobjc-arc", "-o", app / "MacOS/window", HERE / "window.m"],
                   check=True)
    (app / "Info.plist").write_bytes(plistlib.dumps({
        "CFBundleIdentifier": "dev.midnightdev.eviltwin-check", "CFBundleName": "EvilTwinCheck",
        "CFBundleExecutable": "window", "CFBundlePackageType": "APPL", "LSUIElement": True}))
    return subprocess.Popen([app / "MacOS/window", "180", str(ROWS), str(LEVELS)])


def complete(text):
    """How much of the window's content is in what the agent got back."""
    rows = len(set(re.findall(r'"Row (\d+)"', text)))
    deepest = max([int(n) for n in re.findall(r'"Level (\d+)"', text)] or [0])
    return rows == ROWS and deepest == LEVELS, f"{rows:,} of {ROWS:,} rows, {deepest} of {LEVELS} levels"


def run(agent, window):
    number = None
    for _ in range(40):
        found = agent.use("list_windows", app="EvilTwinCheck")
        number = re.search(rf"pid {window.pid}\D.*window_id: (\d+)", found)
        if number or agent.error:
            break
        time.sleep(0.1)
    check("it introduces itself as EvilTwin", agent.hello["serverInfo"].get("title") == "EvilTwin")
    if not check("the window is found by its app's name", bool(number), "" if number else found[:200]):
        return
    here = {"pid": window.pid, "window_id": int(number[1])}
    session = {"session": f"eviltwin-check-{window.pid}"}
    by_name = lambda name, **more: [{"click": {"role": "AXButton", "name": name}, **more}]
    press = lambda steps: agent.use("run_steps", **here, **session, steps=steps, observe={})

    # The first thing this agent does in the window is press something in it.
    text = press(by_name("Send"))
    has_cursor = lambda each: eviltwin_mcp.CURSOR in json.dumps(
        agent.ask("tools/call", {"name": "get_agent_cursor_state", "arguments": each}))
    check("the agent has EvilTwin's cursor", has_cursor(session) and has_cursor({}))
    check("a first press shows what it changed", '"Pressed 1"' in text)
    check("and not the whole window again", len(text) < 3000, f"{len(text):,} characters")
    text = press(by_name("Change the bottom"))
    check("a change at the very bottom is seen", '"Bottom 1"' in text)
    text = press(by_name("Change the deepest"))
    check("a change at the deepest level is seen", '"Deepest 1"' in text)
    text = press(by_name("Does nothing"))
    check("a press that changed nothing says so", "no change" in text)
    press(by_name("Send", expect=[{"text": "Pressed 9"}]))
    check("a result that didn't happen counts as failed", agent.error)

    start = time.time()
    text = agent.use("get_window_state", **here, **session)
    ok, detail = complete(text)
    check("a plain read returns the whole window", ok, f"{detail}, {time.time() - start:.1f} s")
    check("the text is exact, with no picture", '"The quick brown fox 4821"' in text and not agent.pictures)
    check("a password's letters are not in the text", "made-up-password" not in text)
    text = agent.use("get_window_state", **here, **session, max_elements=50)
    check("an agent's own limit is kept, and the cut is reported", len(text) < 6000 and "PARTIAL TREE" in text)

    # A second agent session: narrow read first, then a press by the row it found.
    other = {"session": session["session"] + "-b"}
    text = agent.use("get_window_state", **here, **other, query="Send")
    row, read = re.search(r'\[(\d+)\] AXButton "Send"', text), re.search(r"snapshot_id=(\w+)", text)
    step = lambda token: [{"tool": "click", "args": {**here, "element_token": token}}]
    text = agent.use("run_steps", **here, **other, steps=step(f"{read[1]}:{row[1]}"), observe={})
    check("a press by row works after a narrow read", '"Pressed 3"' in text and len(text) < 3000,
          f"{len(text):,} characters")

    # Two ways an extra read could spoil the agent's next press.
    script = "const a = await cua.getApp({pid: %d, windowId: %d});\n" % tuple(here.values())
    third = {"session": session["session"] + "-c"}
    find = 'return (await a.query({role: "AXButton", name: "Send"}))[0].element_token'
    row = re.search(r"\w+:\d+", agent.use("run_script", script=script + find, **third).partition("return value: ")[2])
    text = agent.use("run_steps", **here, **third, steps=step(row and row[0]), observe={})
    check("a press by a row that a script found works", '"Pressed 4"' in text)
    text = agent.use("get_window_state", **here, **third, query="Send")
    row, read = re.search(r'\[(\d+)\] AXButton "Send"', text), re.search(r"snapshot_id=(\w+)", text)
    agent.use("run_steps", **here, **third, steps=by_name("Bottom button", timeout_ms=300))
    text = agent.use("run_steps", **here, **third, steps=step(f"{read[1]}:{row[1]}"), observe={})
    check("an agent's rows still work after we looked for something else", '"Pressed 5"' in text)

    # Things that go wrong between an agent and its tools.
    agent.start("tools/call", {"name": "run_steps", "arguments": {
        **here, "session": session["session"] + "-d", "steps": by_name("Send"), "observe": {}}})
    agent.send({"method": "notifications/cancelled", "params": {"requestId": agent.count}})
    time.sleep(1)
    status = lambda: agent.use("get_window_state", **here, query="Pressed")
    check("a press cancelled in time doesn't happen", '"Pressed 5"' in status())
    for line in ("not a message", "[1]", '{"id": 90001, "method": "tools/call", "params": {}}', '{"method": ["x"]}',
                 '{"id": 90002, "method": "tools/call", "params": {"name": "list_windows", "arguments": [1]}}',
                 '{"method": "notifications/cancelled", "params": {"requestId": [1]}}'):
        agent.server.stdin.write(line + "\n")
    check("a broken message doesn't stop the rest", '"Pressed 5"' in status())

    by_app = {"app": "EvilTwinCheck"}
    for name, change, target in (("Bottom button", "Bottom 2", here), ("Deep button", "Deepest 2", by_app)):
        text = agent.use("run_steps", **target, **session, steps=by_name(name, timeout_ms=300), observe={})
        token = re.search(r"element_token (\w+:\d+)", text)
        text = press(step(token[1])) if token else text
        check(f'"{name}" can be pressed, though the driver says it isn\'t there', f'"{change}"' in text)
    text = press(by_name("Row 5", timeout_ms=300))  # there is only a line of text with this name
    check("a button that really isn't there stays missing", "no AXButton" in text and "EvilTwin:" not in text)
    text = press(by_name("Change the bottom", expect=[{"text": "Bottom 3", "timeout_ms": 300}]))
    check("a change the driver doesn't see isn't taken for a failed press",
          'AXStaticText "Bottom 3"' in text and "carried out" in text)
    text = press(by_name("Send", wait_for={"text": "Bottom 3", "timeout_ms": 300}))
    check("a wait for what the driver doesn't see is explained",
          "not carried out" in text and '"Pressed 5"' in status())
    text = press(by_name("Does nothing", expect=[{"text": "Bottom 3", "gone": True}]))
    check("what is still there isn't taken for gone", 'AXStaticText "Bottom 3"' in text and "not gone" in text)
    text = press(by_name("Send", wait_for={"text": "Pressed 6", "gone": True}))
    check("what comes back later is not reported", '"Pressed 6"' in text and "EvilTwin:" not in text)
    text = press(by_name("Does nothing", expect=[{"role": "AXButton", "name": "Bottom 3", "timeout_ms": 300}]))
    check("a text isn't taken for a button", agent.error and "EvilTwin:" not in text)
    text = press(by_name("Does nothing", expect=[{"text": "Deep button", "gone": True}])
                 + by_name("No such button", timeout_ms=300))
    check("one step's leftovers aren't offered for another", "not gone" in text and "instead of its name" not in text)

    text = agent.use("run_script", script=script + "return (await a.getState()).tree_markdown // all of it", **session)
    check("a script reads the whole window", *complete(text.replace('\\"', '"')))
    text = agent.use("run_script", script=script + "return a", **session)
    check("a script can hand back the app it found", "EvilTwin Check" in text)

    text = press(by_name("Hide window"))  # sometimes the read comes just before the window is gone
    check("a window that a press hid is reported as unreadable", "could not be read" in text or "1 changed" in text)
    time.sleep(0.6)
    text = agent.use("get_window_state", **here, **session)
    check("a hidden window is reported as unreadable", "Row" not in text and "could not be read" in text)
    text = agent.use("run_script", script=script + "return (await a.getState()).element_count", **session)
    check("and in a script too", "could not be read" in text)
    for each in (session, other, third):
        agent.use("end_session", **each)
    agent.use("start_session", **session)
    check("a session that is started again has it too",  # the driver can take a moment to show it
          any(has_cursor(session) or time.sleep(0.2) for _ in range(10)))
    agent.use("end_session", **session)


def stop(*_):
    sys.exit("FAIL  something hung")


if __name__ == "__main__":
    started = time.time()
    signal.signal(signal.SIGALRM, stop)
    signal.alarm(170)
    with tempfile.TemporaryDirectory() as folder:
        window = open_window(folder)
        try:
            agent = Agent()
            run(agent, window)
            check("it shuts down cleanly", agent.close() == 0)
            if not BARE:
                agent = Agent()
                subprocess.run(["pkill", "-P", str(agent.server.pid)])
                check("it stops when its link to the driver breaks, so the agent can tell",
                      agent.server.wait(10) != 0)
        finally:
            window.terminate()
    print(f"\n{'ALL PASSED' if not failed else f'{len(failed)} FAILED'} in {time.time() - started:.0f} s")
    sys.exit(1 if failed else 0)
