#!/usr/bin/env python3
"""EvilTwin's tools for any agent: cua-driver, without its default limits.

On its own the driver leaves things out unless every single call asks it not to. The look it takes
after a press stops at 250 items, everything stops 25 levels deep without saying so, and no saved
setting changes either. This sits between an agent and the driver and asks every time. Where the
driver has no way to ask, this reads the window itself and adds what was missed to the reply.
A limit the agent sets is kept, and everything else passes through as it is.

    claude mcp add --scope user eviltwin -- /usr/bin/python3 /path/to/evil-twin/stack/cursor/eviltwin_mcp.py
    codex mcp add eviltwin -- /usr/bin/python3 /path/to/evil-twin/stack/cursor/eviltwin_mcp.py

check/check.py tests it with the real driver. Set CUA_DRIVER to use another copy of the driver.
"""
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import traceback
from queue import Empty, Queue

SOCKET = os.path.expanduser("~/Library/Caches/cua-driver/cua-driver.sock")
LIMITS = {"max_elements": 100_000, "max_depth": 200, "timeout_ms": 120_000}
CURSOR = "com.midnightdev.eviltwin"  # setup-cua.sh installs it
PATIENCE = 10  # seconds to wait for a read of our own, because the agent is waiting for its answer
REACH = {"max_elements": 2000, "max_depth": 25}  # how far the driver itself looks for a name
UNREADABLE = ("this window could not be read, so an empty reply doesn't mean an empty window. It may be hidden, "
              "minimised or on another desktop.")

# A script runs inside the driver, so its reads need the limits filled in there. It stays on the same
# line numbers, because the driver's errors name the line.
BEFORE = (
    'const L=%s,R=s=>{if(s&&s.degraded&&!R.told){R.told=1;console.log(%s)}return s},'
    'W=p=>{if(p&&p.getState){const g=p.getState;'
    'Object.defineProperty(p,"getState",{value:async(o={})=>R(await g.call(p,{...L,...o}))})}return p};'
    'return await(async cua=>{' % (json.dumps(LIMITS), json.dumps("EvilTwin: " + UNREADABLE)))
AFTER = (
    '\n})({...cua,getApp:async(...a)=>W(await cua.getApp(...a)),launch:async(...a)=>W(await cua.launch(...a)),'
    'call:async(t,a={})=>t==="get_window_state"?R(await cua.call(t,{...L,...a})):cua.call(t,a)})')


def running():
    """The program behind the running service. macOS names it, because what a program calls itself in the
    process list can be made up."""
    def lsof(*what):
        done = subprocess.run(["/usr/sbin/lsof", *what], capture_output=True, text=True, timeout=10)
        return done.stdout.splitlines()
    try:
        owner = lsof("-t", SOCKET)
        files = lsof("-a", "-p", owner[0], "-d", "txt", "-Fn") if owner else []
    except (OSError, subprocess.TimeoutExpired):
        return None
    return next((name[1:] for name in files if name.endswith("/cua-driver")), None)


def command():
    """How to start the driver. The running service refuses other versions, so use the copy it runs from."""
    driver = os.environ.get("CUA_DRIVER") or running() or shutil.which("cua-driver")
    if not driver:
        sys.exit("EvilTwin can't find cua-driver. Run stack/cursor/setup-cua.sh first.")
    # --embedded: if the service is down, say so and carry on once it is back. Without it the driver opens
    # /Applications/CuaDriver.app instead, and if that is another version, nothing works until it is closed.
    return [driver, "mcp", "--text-only", "--embedded", "--socket", SOCKET]


def whole(args):
    """Did the agent leave it to us how much to read?"""
    return all(args.get(name) is None for name in ("query", "max_elements", "max_depth"))


def lift(args):
    """Ask for everything, except where the agent set a limit of its own."""
    args.update({name: most for name, most in LIMITS.items() if args.get(name) is None})
    return args


def parse(line):
    """A message, or {} for a line that isn't one. That gets passed on as it is, and must not stop the rest."""
    try:
        message = json.loads(line)
    except (ValueError, RecursionError):
        return {}
    return message if isinstance(message, dict) and isinstance(message.get("method", ""), str) else {}


def window(part):
    """The last window named in part of a call, as (pid, window_id)."""
    if isinstance(part, dict):
        if isinstance(part.get("pid"), int) and isinstance(part.get("window_id"), int):
            return part["pid"], part["window_id"]
        part = list(part.values())
    return next(filter(None, map(window, reversed(part))), None) if isinstance(part, list) else None


def matching(rows, role, name, pressing):
    """What the driver would have found: it ignores capitals, and takes an exact name before part of one."""
    role, name = "ax" + re.sub("^ax|[ _-]", "", role.lower()), name.casefold()

    def words(each):  # a press goes by a thing's name only, a check by what it contains too
        return [str(each.get(key) or "").casefold() for key in (["label"] if pressing else ["label", "value"])]
    rows = [each for each in rows if role.startswith("axelement") or each["role"].lower() == role]
    rows = [each for each in rows if any(name in word for word in words(each))]
    return [each for each in rows if name and name in words(each)] or rows


def number(message):
    """A request's id, as text. 7 and "7" are two different ones."""
    return json.dumps(message.get("id"))


def row(each):
    text = f'{each["role"]} "{each.get("label") or ""}"'
    if each.get("value") not in (None, "", each.get("label")):
        text += f' = "{each["value"]}"'
    if each.get("enabled") is False:
        text += ", disabled"
    return text + (f', element_token {each["element_token"]}' if "element_token" in each else "")


def data(result):
    return result.get("structuredContent") or {}


def note(result, text):
    """Tell the agent something. Some agents see only the text of a reply, others only the data."""
    result.setdefault("content", []).append({"type": "text", "text": "EvilTwin: " + text})
    if "structuredContent" in result:
        result["structuredContent"]["eviltwin"] = "\n".join(filter(None, [data(result).get("eviltwin"), text]))


def writer(pipe):
    lock = threading.Lock()

    def write(message):
        line = message if isinstance(message, bytes) else json.dumps(message).encode() + b"\n"
        with lock:
            pipe.write(line)
            pipe.flush()
    return write


class GivenUp(Exception):
    """Nobody is waiting for this call any more: the agent cancelled it, or the driver has gone."""


class Relay:
    def __init__(self):
        self.driver = subprocess.Popen(command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.to_driver, self.to_agent = writer(self.driver.stdin), writer(sys.stdout.buffer)
        self.me = "eviltwin-" + os.urandom(4).hex()  # names our own calls and our own session
        self.numbers = itertools.count(1)
        self.lock = threading.Lock()  # so a call can't be cancelled and sent at the same moment
        self.waiting = {}  # request id, as text: the queue its reply goes into
        self.cancelled = set()  # the ids of requests the agent has given up on
        self.read = set()  # windows the driver has a whole read of to compare with
        self.latest = {}  # session: set once its latest call has gone to the driver
        self.active = {}  # session: when it last did something
        self.methods = {"initialize": self.introduce, "tools/list": self.list_tools}
        self.tools = {"get_window_state": self.get_window_state, "run_steps": self.run_steps,
                      "run_script": self.run_script, "start_session": self.start_session,
                      "end_session": self.end_session}

    def run(self):
        reader = threading.Thread(target=self.replies, daemon=True)
        reader.start()
        try:
            for line in sys.stdin.buffer:
                message = parse(line)
                if message.get("method") == "notifications/cancelled" and isinstance(message.get("params"), dict):
                    self.give_up(json.dumps(message["params"].get("requestId")))
                tool, args = self.handler(message)
                if tool:
                    session = str(args.get("session"))
                    before, self.latest[session] = self.latest.get(session), threading.Event()
                    threading.Thread(target=self.answer, daemon=True,
                                     args=(message, tool, args, before, self.latest[session])).start()
                else:
                    self.to_driver(line)
            self.driver.stdin.close()
        except OSError:
            pass  # the driver has gone
        reader.join()  # this ends the program

    def replies(self):
        for line in self.driver.stdout:
            message = parse(line)
            answer = None if "method" in message else self.waiting.pop(number(message), None)
            answer.put(message) if answer else self.to_agent(line)
        # No driver, no tools. Let answers that are already here reach the agent, then stop, so it sees that.
        for each in list(self.waiting):
            self.give_up(each)
        for thread in threading.enumerate():
            if thread not in (threading.main_thread(), threading.current_thread()):
                thread.join(2)
        os._exit(self.driver.wait())

    def handler(self, message):
        """What deals with this message, and its arguments. Without one the driver gets the message as it is, and
        says what is wrong with it if it isn't a proper call."""
        method, params = message.get("method"), message.get("params")
        if message.get("id") is None:
            return None, {}
        if method == "tools/call" and isinstance(params, dict) and isinstance(params.get("name"), str):
            args = params.get("arguments") or {}
            if isinstance(args, dict):
                params["arguments"] = args
                return self.tools.get(params["name"], lambda args, send: send()), args
        return self.methods.get(method), {}

    def answer(self, message, tool, args, before, sent):
        """One call, from start to finish. Calls in one session reach the driver in the order the agent made them,
        even when one needs a read of our own first."""
        reply = {}

        def send():
            answer = self.start(message)
            sent.set()
            got = answer.get()
            if got is None:
                raise GivenUp
            reply.update(got)
            return reply.get("result", {})
        try:
            if before:
                before.wait()
            if number(message) in self.cancelled:
                raise GivenUp
            try:
                if message["method"] == "tools/call":
                    self.wake(args)
                tool(args, send)
            except GivenUp:
                raise
            except Exception:  # whatever goes wrong here, the agent still gets the driver's own answer
                traceback.print_exc()
                reply or send()
            self.to_agent(reply)
        except GivenUp:
            pass
        finally:
            sent.set()

    def start(self, message):
        """Send a call to the driver. Its reply goes into the queue this returns."""
        with self.lock:
            if number(message) in self.cancelled:
                raise GivenUp  # before anything is pressed
            answer = self.waiting[number(message)] = Queue()
            self.to_driver(message)
        return answer

    def give_up(self, call):
        """The driver never answers a cancelled call, so stop waiting for it."""
        with self.lock:
            self.cancelled.add(call)
            answer = self.waiting.pop(call, None)
        if answer:
            answer.put(None)

    def call(self, tool, **args):
        """A call of our own, which the agent never sees. If it takes too long, the agent's own call goes on."""
        answer = self.start({"jsonrpc": "2.0", "id": f"{self.me}-{next(self.numbers)}", "method": "tools/call",
                             "params": {"name": tool, "arguments": args}})
        try:
            return data((answer.get(timeout=PATIENCE) or {}).get("result", {}))
        except Empty:
            return {}

    def wake(self, args):
        """The driver starts a session over when nothing has happened in it for five minutes. It then has nothing to
        compare a window with, and shows the driver's own cursor. Unless the agent picks one, give it EvilTwin's."""
        session, now = args.get("session"), time.monotonic()
        idle, self.active[session] = now - self.active.get(session, now - 1000), now
        if idle > 290:
            self.forget(session)
            if not (args.get("cursor_theme") or args.get("theme_id")):
                name = session or self.call("get_agent_cursor_state").get("session")
                self.call("set_agent_cursor_theme", session=name, theme_id=CURSOR, reduced_motion="off")

    def forget(self, session):
        self.read.difference_update([each for each in list(self.read) if each[0] == session])

    def look(self, where, session, **more):
        """Read a window for ourselves."""
        args = {"pid": where[0], "window_id": where[1], "include_screenshot": False, **LIMITS, "timeout_ms": 8_000}
        if session:
            args["session"] = session
        return self.call("get_window_state", **{**args, **more})

    def read_first(self, where, session, args):
        """Read a new window whole, so the driver can later say what changed instead of sending it all.

        This has to come before the agent's own first read: a newer read makes older row numbers stale.
        """
        if where and (session, where) not in self.read:
            state = self.look(where, session, timeout_ms=min(args.get("timeout_ms") or 8_000, 8_000))
            self.remember(where, session, state or {"snapshot_id": "none"})  # don't wait for a stuck window again

    def remember(self, where, session, state):
        if state.get("snapshot_id"):  # a window that couldn't be read has none
            self.read.add((session, where))

    def warn(self, result, state):
        if state.get("degraded"):
            note(result, f"{UNREADABLE} ({state.get('degraded_reason')})")

    def start_session(self, args, send):
        """A session that has ended can't be given a cursor until it has started again."""
        send()
        self.active.pop(args.get("session"), None)
        self.wake(args)

    def end_session(self, args, send):
        send()
        self.forget(args.get("session"))

    def get_window_state(self, args, send):
        session, everything = args.get("session"), whole(args)
        if not everything:
            self.read_first(window(args), session, args)
        lift(args)
        result = send()
        if everything:
            self.remember(window(args), session, data(result))
        self.warn(result, data(result))

    def run_steps(self, args, send):
        steps, look = args.get("steps") or [], args.get("observe")
        for step in steps:
            if isinstance(step, dict) and step.get("tool") == "get_window_state":
                step["args"] = lift(step.get("args") or {})
        if look is True or isinstance(look, dict):
            look = {} if look is True else look
            # A step can point at something by an earlier read, and a new read would make that out of date.
            points = re.search('"(element_token|element_index|snapshot_id|capture_id|ui_tree_revision)"',
                               json.dumps(steps))
            if whole(look) and not points:
                self.read_first(window([{**args, "steps": None}, steps, look]), args.get("session"), look)
            args["observe"] = lift(look)
        result = send()
        self.warn(result, (data(result).get("observation") or {}).get("state") or {})
        self.look_again(result, args)

    def look_again(self, result, args):
        """The driver looks for a name in the first 2,000 items and 25 levels. Past that it says that what is there
        isn't, and that what is still there has gone. Look for those in the whole window."""
        doubts = {}  # a window and what went wrong: the things to look for, as (role, name)
        for step, done in zip(args.get("steps") or [], data(result).get("steps") or []):
            where = window([{**args, "steps": None}, step, done])
            if done.get("ok"):
                for check in [step.get("wait_for") or {}, *(step.get("expect") or [])]:
                    if check.get("gone") and not check.keys() & {"app", "window"}:
                        name = check.get("text") or check.get("name") or check.get("label") or ""
                        doubts.setdefault((where, "gone"), []).append((check.get("role") or "element", name))
            elif done.get("code") == "not_found":
                asked = re.search(r'(?:^|: )no (.+?)(?: "(.+?)")? in (?:.+? )?window (\d+)', done.get("message", ""))
                if asked:
                    if not where or where[1] != int(asked[3]):
                        windows = self.call("list_windows").get("windows", [])
                        where = next((window(each) for each in windows if each["window_id"] == int(asked[3])), None)
                    doubts[where, done.get("phase")] = [(asked[1], asked[2] or "")]
        for (where, problem), things in doubts.items():
            if where:
                self.tell(result, args.get("session"), where, problem, things)

    def tell(self, result, session, where, problem, things):
        """Add what the whole window has of the things the driver didn't find."""
        def find(**how):
            # In a session of our own, because another read in the agent's would make its row numbers out of date.
            seen = self.look(where, f"{self.me}-{session}", tree_format="elements", **how)
            rows = seen.get("elements", []) + ([] if problem == "find" else seen.get("observations", []))
            return seen, [each for role, name in things for each in matching(rows, role, name, problem == "find")]
        seen, rows = find(query="|".join(name or role for role, name in things))
        if problem == "gone":
            # What the driver can see now, it could see then. So that has come back, and the check was right.
            # Without a query, because with one the limits count only what matches it.
            back = [(each["role"], each.get("label")) for each in find(**REACH)[1]] if rows else []
            rows = [each for each in rows if (each["role"], each.get("label")) not in back]
        elif not seen:
            self.warn(result, {"degraded": True, "degraded_reason": "it didn't answer"})
        advice = {"find": "If one of these is what you want, give its element_token instead of its name.",
                  "wait_for": "The step itself was not carried out. Try it again without wait_for.",
                  "expect": "The step itself was carried out, so don't repeat it.",
                  "gone": "So this has not gone, though the check passed."}.get(problem, "")
        if rows:
            found = "the driver looks through 2,000 items and 25 levels at most. The whole window has:"
            note(result, "\n".join([found, *map(row, rows[:20]), advice]).rstrip())

    def run_script(self, args, send):
        if isinstance(args.get("script"), str):
            args["script"] = BEFORE + args["script"] + AFTER
        args.setdefault("max_calls", 500)  # the most the driver allows
        args.setdefault("timeout_ms", 120_000)
        result = send()
        value = "return value: " + json.dumps(data(result).get("value"), ensure_ascii=False)
        for part in result.get("content", []):  # the driver cuts this text at 8,000 characters
            if part.get("type") == "text":
                part["text"] = re.sub(r"(?m)^return value: .*…$", lambda _: value, part["text"], count=1)

    def introduce(self, _, send):
        """Agents meet EvilTwin. They still need the app's own name, because that is the one macOS shows."""
        hello = send()
        hello["serverInfo"].update(name="eviltwin", title="EvilTwin")
        about = "These tools are EvilTwin. On this Mac the app behind them is listed as Cua Driver."
        hello["instructions"] = about + "\n\n" + hello.get("instructions", "")

    def list_tools(self, _, send):
        """Agents plan around the limits they read about, so describe the ones that still apply."""
        for tool in send().get("tools", []):
            about = tool.get("inputSchema", {}).get("properties", {})
            if tool["name"] == "get_window_state":
                for name in LIMITS:
                    about[name]["description"] = "Leave this out to read everything."
            elif tool["name"] == "run_steps":
                look = about["observe"]
                look["description"] = look["description"].replace(" and max_elements=250", "")
                tool["description"] += (" Names and checks are looked up in the first 2,000 items and 25 levels. If "
                                        "that missed something, the reply ends with what the window has.")
            elif tool["name"] == "run_script":
                tool["description"] += (" getState reads the whole window. Finding things by name in a script stops at "
                                        "2,000 items and 25 levels.")
                about["max_calls"]["description"] = "Default 500, the most allowed."
                about["timeout_ms"]["description"] = "Default 120000, the most allowed."
            elif tool["name"] == "verify_state":
                tool["description"] += (" It looks at 2,000 items and 25 levels at most. In a bigger window, read it "
                                        "with get_window_state instead.")


if __name__ == "__main__":
    Relay().run()
