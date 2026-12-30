#!/usr/bin/env python3
"""Click in a window with the blue agent cursor, without moving the real pointer.

Wraps the cua-driver CLI (`cua-driver call <tool> '<json>'`). Every session is
started with the `cua.default` cursor theme and reduced motion off, so the
blue cursor arcs, loops and ripples on each click while `NSEvent.mouseLocation`
(and CGEvent's real cursor) stays exactly where the user left it.

Examples:
  blue_click.py windows --app "Google Chrome"
  blue_click.py snapshot --pid 123 --window-id 456 --out /tmp/window.png --query robot
  blue_click.py click-text --pid 123 --window-id 456 --label "I'm not a robot"
  blue_click.py click-xy   --pid 123 --window-id 456 --x 540 --y 310
  blue_click.py cursor     --session evil-twin
  blue_click.py end        --session evil-twin

Coordinates for click-xy are pixels in the PNG `get_window_state` returns for
that window (top-left origin); cua-driver rescales them to window points.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys

DEFAULT_SESSION = "evil-twin"
CURSOR_THEME = "cua.default"


class CuaError(RuntimeError):
    pass


def cua(tool: str, args: dict, timeout: int = 60):
    """Run one cua-driver tool call and return its parsed JSON payload."""
    proc = subprocess.run(
        ["cua-driver", "call", tool, json.dumps(args)],
        capture_output=True, text=True, timeout=timeout,
    )
    out = proc.stdout.strip()
    if proc.returncode != 0:
        raise CuaError(out or proc.stderr.strip() or f"{tool} failed")
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        # Some commands print a plain-text line on success.
        return {"text": out}


def start_session(session: str, reduced_motion: str = "off"):
    return cua("start_session", {
        "session": session,
        "cursor_theme": {"theme_id": CURSOR_THEME, "reduced_motion": reduced_motion},
    })


def end_session(session: str):
    return cua("end_session", {"session": session})


def cmd_windows(a) -> int:
    data = cua("list_windows", {"on_screen_only": not a.all})
    rows = [w for w in data.get("windows", [])
            if a.app is None or a.app.lower() in (w.get("app_name") or "").lower()]
    for w in rows:
        b = w.get("bounds") or {}
        print(f"{w.get('pid')}\t{w.get('window_id')}\t{w.get('app_name')}\t"
              f"{b.get('width', '?')}x{b.get('height', '?')}\t{w.get('title') or ''}")
    if not rows:
        print("no matching windows", file=sys.stderr)
    return 0


def _snapshot(args, session: str):
    params = {
        "pid": args.pid,
        "window_id": args.window_id,
        "session": session,
        "include_screenshot": bool(args.out),
        "max_elements": 100_000,  # without these two the driver stops early
        "max_depth": 200,
    }
    if args.out:
        params["screenshot_out_file"] = args.out
    query = getattr(args, "query", None)
    if query:
        params["query"] = query
    snap = cua("get_window_state", params, timeout=130)  # a very large window can take two minutes
    if isinstance(snap, dict) and snap.get("code"):
        raise CuaError(f"{snap.get('code')} (pid {snap.get('pid')}, window {snap.get('window_id')}): "
                       f"{snap.get('suggestion', '')}".strip())
    return snap


def _with_session(args, fn):
    """Run fn(session) starting a session only when the caller did not pass one."""
    session = getattr(args, "session", None) or DEFAULT_SESSION
    own = not getattr(args, "session", None)
    if own:
        start_session(session, getattr(args, "reduced_motion", "off"))
    try:
        return fn(session)
    finally:
        if own:
            try:
                end_session(session)
            except CuaError:
                pass


def cmd_snapshot(a) -> int:
    def go(session):
        snap = _snapshot(a, session)
        elements = snap.get("elements") or []
        print(f"window: {snap.get('window_title')!r}  app: {snap.get('app_name')}")
        print(f"snapshot: {snap.get('snapshot_id')}  elements: {snap.get('total_element_count', len(elements))}")
        if a.out:
            print(f"screenshot: {snap.get('screenshot_file_path', a.out)}")
        for e in elements[: a.limit]:
            frame = e.get("frame") or {}
            text = e.get("label") or e.get("value") or ""
            print(f"  [{e.get('element_index')}] {e.get('role')} {text!r} "
                  f"@ {frame.get('x')},{frame.get('y')} {frame.get('w')}x{frame.get('h')}")
        for line in (snap.get("tree_markdown") or "").splitlines()[: a.limit]:
            if line.strip():
                print(f"  md| {line}")
        return 0

    if a.keep:
        session = a.session or DEFAULT_SESSION
        if not a.session:
            start_session(session, a.reduced_motion)
        return go(session)
    return _with_session(a, go)


def cmd_click_text(a) -> int:
    def go(session):
        """Click the first AX element whose label/value contains --label."""
        snap = _snapshot(a, session)
        needle = a.label.lower()
        match = None
        for e in snap.get("elements") or []:
            text = " ".join(str(e.get(k) or "") for k in ("label", "value", "title"))
            if needle in text.lower():
                match = e
                break
        if match is None:
            # Fall back to the markdown tree: `[element_index N] AXCheckBox "I'm not a robot"`.
            for line in (snap.get("tree_markdown") or "").splitlines():
                if needle in line.lower() and "[element_index" in line:
                    idx = int(line.split("[element_index", 1)[1].split("]", 1)[0])
                    for e in snap.get("elements") or []:
                        if e.get("element_index") == idx:
                            match = e
                            break
                    if match is None:
                        match = {"element_index": idx, "role": "unknown", "label": line.strip()}
                    break
        if match is None:
            print(f"no element containing {a.label!r} in {snap.get('window_title')!r}", file=sys.stderr)
            return 1
        result = cua("click", {
            "pid": a.pid,
            "window_id": a.window_id,
            "element_index": match.get("element_index"),
            "snapshot_id": snap.get("snapshot_id"),
            "session": session,
            "delivery_mode": a.delivery_mode,
        })
        print(json.dumps(result))
        return 0

    return _with_session(a, go)


def cmd_click_xy(a) -> int:
    def go(session):
        """Click at window-screenshot pixel coordinates (x, y) in the background."""
        result = cua("click", {
            "pid": a.pid,
            "window_id": a.window_id,
            "x": a.x,
            "y": a.y,
            "session": session,
            "delivery_mode": a.delivery_mode,
        })
        print(json.dumps(result))
        return 0

    return _with_session(a, go)


def cmd_cursor(a) -> int:
    session = a.session or DEFAULT_SESSION
    start_session(session, a.reduced_motion)
    print(json.dumps(cua("get_agent_cursor_state", {"session": session}), indent=2))
    return 0


def cmd_end(a) -> int:
    print(json.dumps(end_session(a.session or DEFAULT_SESSION)))
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def add_target(sp, with_label=False, with_xy=False):
        sp.add_argument("--pid", type=int, required=True)
        sp.add_argument("--window-id", type=int, required=True)
        sp.add_argument("--session", help=f"cua-driver session label (default {DEFAULT_SESSION})")
        sp.add_argument("--reduced-motion", default="off", choices=["off", "on", "auto"])
        sp.add_argument("--out", help="write the window screenshot PNG here")
        if with_label:
            sp.add_argument("--label", required=True, help="AX label/value substring to click")
            sp.add_argument("--delivery-mode", default="background", choices=["background", "foreground"])
        if with_xy:
            sp.add_argument("--x", type=int, required=True)
            sp.add_argument("--y", type=int, required=True)
            sp.add_argument("--delivery-mode", default="background", choices=["background", "foreground"])

    w = sub.add_parser("windows", help="list windows (pid, window_id, app, size, title)")
    w.add_argument("--app", help="only apps whose name contains this")
    w.add_argument("--all", action="store_true", help="include off-screen windows")
    w.set_defaults(func=cmd_windows)

    s = sub.add_parser("snapshot", help="read the AX tree (+ screenshot) of a window")
    add_target(s, with_label=False)
    s.add_argument("--query", help="only show matching elements")
    s.add_argument("--limit", type=int, default=12)
    s.add_argument("--keep", action="store_true", help="do not end the session afterwards")
    s.set_defaults(func=cmd_snapshot)

    ct = sub.add_parser("click-text", help="click an AX element by label via AXPress (background)")
    add_target(ct, with_label=True)
    ct.set_defaults(func=cmd_click_text)

    cx = sub.add_parser("click-xy", help="click by window-screenshot pixel coordinates (background)")
    add_target(cx, with_xy=True)
    cx.set_defaults(func=cmd_click_xy)

    c = sub.add_parser("cursor", help="show the agent cursor state (starts the session)")
    c.add_argument("--session")
    c.add_argument("--reduced-motion", default="off", choices=["off", "on", "auto"])
    c.set_defaults(func=cmd_cursor)

    e = sub.add_parser("end", help="end the session")
    e.add_argument("--session")
    e.set_defaults(func=cmd_end)
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.func(args)
    except CuaError as exc:
        print(f"cua-driver error: {exc}", file=sys.stderr)
        return 1
    except subprocess.TimeoutExpired:
        print("cua-driver timed out", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
