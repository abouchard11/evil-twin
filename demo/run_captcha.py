#!/usr/bin/env python3
"""Solve a real reCAPTCHA v2 with the blue agent cursor and assert success.

What it does, start to finish:
  1. Finds the Chrome window showing the captcha page (or takes --pid/--window-id).
  2. Starts a cua-driver session with the installed Evil Twin cursor theme
     (`com.midnightdev.eviltwin`, built from demo/build_cursor_theme.py; falls
     back to env EVIL_TWIN_CURSOR_THEME). The session label is "Evil Twin" so
     the badge chip under the cursor reads Evil Twin (needs `cua-driver config
     set cursor.badges verbose`). Clicks are background-only — the real
     pointer never moves.
  3. Ticks "I'm not a robot" (AX press, falling back to a pixel click).
  4. If an image grid opens: reads the instruction (AX/OCR), asks a vision
     model which tiles match, clicks those tiles, clicks VERIFY.
  5. Clicks Submit / Create account and asserts the page says
     "Verification Success... Hooray!" (reCAPTCHA v2 demo page and demo/page).

Examples:
  python3 demo/run_captcha.py --open https://www.google.com/recaptcha/api2/demo
  python3 demo/run_captcha.py --pid 123 --window-id 456 --submit-label Submit
  python3 demo/run_captcha.py --dry-run          # read state only, click nothing

Environment for the tile classifier (any OpenAI-compatible vision model):
  EVIL_TWIN_VISION_BASE_URL   default https://api.openai.com/v1
  EVIL_TWIN_VISION_API_KEY    required for grid challenges
  EVIL_TWIN_VISION_MODEL      default gpt-4.1-mini
Or pass --cells 1,4,7 by hand (--classifier manual).
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROME_BRIDGE = ROOT / "stack" / "chrome"
OCR_SWIFT = Path(__file__).resolve().parent / "ocr.swift"
DEFAULT_SESSION = "Evil Twin"
CURSOR_THEME = os.environ.get("EVIL_TWIN_CURSOR_THEME", "com.midnightdev.eviltwin")

INSTRUCTION_RE = re.compile(r"select (all|each)[^\n]{0,80}", re.I)
# The success view of reCAPTCHA v2 / demo/page. Keep it specific: AX text also
# contains form field values, so a bare "hooray" (e.g. hooray@example.com) is not enough.
SUCCESS_RE = re.compile(r"verification\s+success", re.I)


# --------------------------------------------------------------------------- cua-driver
class CuaError(RuntimeError):
    pass


def cua(tool: str, args: dict, timeout: int = 90):
    proc = subprocess.run(
        ["cua-driver", "call", tool, json.dumps(args)],
        capture_output=True, text=True, timeout=timeout,
    )
    out = proc.stdout.strip()
    if proc.returncode != 0:
        raise CuaError(out or proc.stderr.strip() or f"{tool} failed (exit {proc.returncode})")
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return {"text": out}


def log(msg: str) -> None:
    print(f"[run_captcha {time.strftime('%H:%M:%S')}] {msg}", flush=True)


def pointer_pos() -> tuple[float, float] | None:
    """The real pointer's screen position, via AppKit NSEvent.mouseLocation."""
    js = 'ObjC.import("AppKit"); const p = $.NSEvent.mouseLocation; JSON.stringify({x:p.x,y:p.y})'
    try:
        proc = subprocess.run(["osascript", "-l", "JavaScript", "-e", js],
                              capture_output=True, text=True, timeout=15)
        data = json.loads(proc.stdout.strip())
        return float(data["x"]), float(data["y"])
    except (subprocess.TimeoutExpired, OSError, ValueError, KeyError):
        return None


# --------------------------------------------------------------------------- window
class Window:
    def __init__(self, pid: int, window_id: int, session: str, bounds: dict):
        self.pid = pid
        self.window_id = window_id
        self.session = session
        self.bounds = bounds
        self.tmp = Path(tempfile.mkdtemp(prefix="evil-twin-captcha-"))
        self.shot = self.tmp / "window.png"
        self.shot_n = 0
        self.snapshot = None
        self.keep_tmp = False

    def start(self, reduced_motion: str = "off"):
        out = cua("start_session", {
            "session": self.session,
            "cursor_theme": {"theme_id": CURSOR_THEME, "reduced_motion": reduced_motion},
            # The session label chip ("Evil Twin") under the cursor. cua-driver's
            # global cursor.badges must be "verbose" for the chip to actually draw
            # (see docs/HOW-IT-WORKS.md -> cursor badge).
            "cursor_badge": {"show_session_label": True},
        })
        # A revived session (and a fresh one after a daemon restart) ignores
        # start_session's cursor_theme and falls back to cua.default, so select
        # the installed Evil Twin theme explicitly too.
        try:
            cua("set_agent_cursor_theme", {
                "session": self.session,
                "theme_id": CURSOR_THEME,
                "reduced_motion": reduced_motion,
            })
        except (CuaError, subprocess.TimeoutExpired):
            pass
        return out

    def end(self):
        try:
            cua("end_session", {"session": self.session})
        except (CuaError, subprocess.TimeoutExpired):
            pass
        self.cleanup()

    def cleanup(self):
        if not self.keep_tmp:
            shutil.rmtree(self.tmp, ignore_errors=True)

    def read(self, keep_screenshot: bool = True) -> dict:
        self.shot_n += 1
        path = self.tmp / f"shot-{self.shot_n}.png"
        params = {
            "pid": self.pid, "window_id": self.window_id, "session": self.session,
            "include_screenshot": True, "screenshot_out_file": str(path),
            "max_elements": 4000,
            # The PNG is capped (~1568 px long edge), so Retina windows come back
            # downscaled; PixelMap derives the true px/point scale from
            # screenshot_width / window width.
        }
        snap = cua("get_window_state", params)
        if isinstance(snap, dict) and snap.get("code"):
            raise CuaError(f"{snap.get('code')} (pid {self.pid}, window {self.window_id}): "
                           f"{snap.get('suggestion', '')}".strip())
        snap["_png"] = str(path) if Path(path).exists() else None
        self.snapshot = snap
        if not keep_screenshot:
            pass
        return snap

    def click_xy(self, x: float, y: float, delivery_mode: str | None = None):
        mode = delivery_mode or getattr(self, "delivery_mode", "background")
        # Move the agent cursor onto the target first: a move re-reveals the
        # session-label chip under the cursor for ~0.5 s, so the click (and the
        # frame right after it) shows who is acting.
        try:
            cua("move_cursor", {
                "session": self.session,
                "target": {"kind": "window", "pid": self.pid, "window_id": self.window_id},
                "x": int(round(x)), "y": int(round(y)),
            })
            # Let the label chip stay up long enough to be seen (and captured);
            # the click itself swaps the badge for delivery/target chips.
            time.sleep(0.3)
        except (CuaError, subprocess.TimeoutExpired):
            pass
        return cua("click", {
            "pid": self.pid, "window_id": self.window_id, "session": self.session,
            "x": int(round(x)), "y": int(round(y)), "delivery_mode": mode,
        })

    def click_element(self, element: dict, delivery_mode: str | None = None):
        mode = delivery_mode or getattr(self, "delivery_mode", "background")
        snap = self.snapshot or self.read()
        return cua("click", {
            "pid": self.pid, "window_id": self.window_id, "session": self.session,
            "element_index": element["element_index"], "snapshot_id": snap["snapshot_id"],
            "delivery_mode": mode,
        })


def find_window(title_re: str, pid: int | None = None, window_id: int | None = None) -> Window:
    if pid and window_id:
        data = cua("list_windows", {"include_hidden": True})
        bounds = {}
        for w in data.get("windows", []):
            if w.get("pid") == pid and w.get("window_id") == window_id:
                bounds = w.get("bounds") or {}
                break
        return Window(pid, window_id, DEFAULT_SESSION, bounds)
    data = cua("list_windows", {"on_screen_only": True})
    rx = re.compile(title_re, re.I)
    candidates = [
        w for w in data.get("windows", [])
        if "chrome" in (w.get("app_name") or "").lower()
        and rx.search(w.get("title") or "")
        and (pid is None or w.get("pid") == pid)
    ]
    if not candidates:
        raise SystemExit(f"no on-screen Chrome window matching {title_re!r} — pass --pid/--window-id or --open URL")
    candidates.sort(key=lambda w: w.get("z_index") or 0, reverse=True)
    w = candidates[0]
    log(f"window: pid={w['pid']} id={w['window_id']} title={w.get('title')!r}")
    return Window(w["pid"], w["window_id"], DEFAULT_SESSION, w.get("bounds") or {})


# --------------------------------------------------------------------------- OCR
_ocr_bin: Path | None = None


def ocr_bin() -> Path:
    global _ocr_bin
    if _ocr_bin and _ocr_bin.exists():
        return _ocr_bin
    out = Path(tempfile.gettempdir()) / "evil-twin-ocr"
    if not out.exists():
        log("compiling ocr.swift (macOS Vision)…")
        subprocess.run(["swiftc", "-O", str(OCR_SWIFT), "-o", str(out)], check=True)
    _ocr_bin = out
    return out


def ocr(png: str) -> list[dict]:
    """Returns OCR boxes [{x,y,w,h,text}] in screenshot pixels."""
    proc = subprocess.run([str(ocr_bin()), png], capture_output=True, text=True)
    boxes = []
    for line in proc.stdout.splitlines():
        parts = line.split("\t", 4)
        if len(parts) == 5 and parts[0].lstrip("-").isdigit():
            x, y, w, h = (int(v) for v in parts[:4])
            boxes.append({"x": x, "y": y, "w": w, "h": h, "cx": x + w / 2, "cy": y + h / 2,
                          "text": parts[4].strip()})
    return boxes


def ocr_text(png: str) -> str:
    return "\n".join(b["text"] for b in ocr(png))


# --------------------------------------------------------------------------- AX helpers
def ax_text(snap: dict) -> str:
    return (snap.get("tree_markdown") or "") + "\n" + "\n".join(
        f"{e.get('role', '')} {e.get('label', '')} {e.get('value', '')}"
        for e in (snap.get("elements") or [])
    )


def find_ax(snap: dict, pattern: str) -> dict | None:
    rx = re.compile(pattern, re.I)
    for e in snap.get("elements") or []:
        text = " ".join(str(e.get(k) or "") for k in ("label", "value", "title"))
        if rx.search(text):
            return e
    # Fall back to markdown rows: `[element_index 42] AXButton "Submit"`
    for line in (snap.get("tree_markdown") or "").splitlines():
        if rx.search(line) and "[element_index" in line:
            idx = int(line.split("[element_index", 1)[1].split("]", 1)[0])
            return {"element_index": idx, "label": line.strip(), "role": "unknown"}
    return None


# --------------------------------------------------------------------------- Chrome bridge + geometry
def chrome_tabs(timeout: int = 20) -> list[tuple[str, str, str]]:
    """[(window_id, tab_id, url)] from stack/chrome/tabs.sh; [] if unavailable."""
    tabs = CHROME_BRIDGE / "tabs.sh"
    if not tabs.exists():
        return []
    try:
        out = subprocess.run(["zsh", str(tabs)], capture_output=True, text=True, timeout=timeout).stdout
    except (subprocess.TimeoutExpired, OSError):
        return []
    rows = []
    for ln in out.splitlines():
        parts = ln.split(" ", 2)
        if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
            rows.append((parts[0], parts[1], parts[2]))
    return rows


def _url_matches(url: str, hint: str) -> bool:
    if not hint:
        return True
    if "|" in hint:
        alts = [a for a in hint.split("|") if a]
        rx = re.compile("|".join(re.escape(a) for a in alts), re.I)
        return bool(rx.search(url))
    return hint.lower() in url.lower()


def cdp_targets(port: int) -> list[dict]:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5) as resp:
            return json.loads(resp.read())
    except (OSError, ValueError):
        return []


# Set when this run opens a tab over CDP (--open) so later evaluations stay on
# that target instead of picking the first URL match again.
_CDP_TARGET_ID: str | None = None
# Left edge (screen x) of the window being captured and clicked; used to prefer
# the CDP page that lives in that window when several tabs match the URL hint.
_CDP_WINDOW_X: float | None = None


def _cdp_eval_ws(ws_url: str, js: str, timeout: int) -> str | None:
    """One Runtime.evaluate round-trip on a CDP websocket. Needs `websockets`."""
    try:
        from websockets.sync.client import connect
    except ImportError:
        log("python package 'websockets' is missing; cannot use --cdp-port")
        return None
    try:
        with connect(ws_url, open_timeout=timeout,
                     max_size=16 * 1024 * 1024) as ws:
            ws.send(json.dumps({"id": 1, "method": "Runtime.evaluate",
                                "params": {"expression": js, "returnByValue": True,
                                           "awaitPromise": True}}))
            while True:
                msg = json.loads(ws.recv(timeout=timeout))
                if msg.get("id") == 1:
                    break
    except Exception as exc:  # connection/timeout errors are non-fatal for the caller
        log(f"cdp eval failed: {type(exc).__name__}")
        return None
    if "exceptionDetails" in (msg.get("result") or {}):
        return None
    value = ((msg.get("result") or {}).get("result") or {}).get("value")
    if value is None:
        return None
    return value if isinstance(value, str) else json.dumps(value)


def cdp_eval(js: str, port: int, url_hint: str = "", timeout: int = 25) -> str | None:
    """Evaluate JS in the matching Inspector page target over CDP."""
    pages = [t for t in cdp_targets(port)
             if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
    if _CDP_TARGET_ID:
        pages = [t for t in pages if t.get("id") == _CDP_TARGET_ID]
        if not pages:
            log("pinned CDP target is gone; not falling back to another tab")
            return None
    matching = [t for t in pages if _url_matches(t.get("url", ""), url_hint)]
    if not matching:
        return None
    if _CDP_WINDOW_X is not None and len(matching) > 1:
        probe = "JSON.stringify({x: window.screenX + (window.outerWidth - window.innerWidth)})"
        for t in matching:
            raw = _cdp_eval_ws(t["webSocketDebuggerUrl"], probe, timeout)
            try:
                if raw and abs(float(json.loads(raw)["x"]) - _CDP_WINDOW_X) <= 2:
                    matching = [t]
                    break
            except (ValueError, KeyError, TypeError):
                continue
    return _cdp_eval_ws(matching[0]["webSocketDebuggerUrl"], js, timeout)


def chrome_eval(js: str, url_hint: str = "", timeout: int = 20,
                tab: tuple[str, str] | None = None,
                cdp_port: int | None = None) -> str | None:
    """Run JS in the matching Chrome tab (CDP when --cdp-port is set, else the JXA bridge)."""
    if cdp_port:
        return cdp_eval(js, cdp_port, url_hint=url_hint, timeout=timeout)
    run = CHROME_BRIDGE / "run.sh"
    if not run.exists():
        return None
    if tab:
        wid, tid = tab
    else:
        rows = chrome_tabs(timeout)
        if url_hint:
            # "a|b|c" is a set of alternatives (the default hint); a plain hint
            # from the user stays a literal substring, even with ? or + in it.
            if "|" in url_hint:
                alts = [a for a in url_hint.split("|") if a]
                rx = re.compile("|".join(re.escape(a) for a in alts), re.I)
                rows = [r for r in rows if rx.search(r[2])]
            else:
                rows = [r for r in rows if url_hint.lower() in r[2].lower()]
        if not rows:
            return None
        wid, tid = rows[0][0], rows[0][1]
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as fh:
        fh.write(js)
        js_path = fh.name
    try:
        proc = subprocess.run(["zsh", str(run), wid, tid, js_path],
                              capture_output=True, text=True, timeout=timeout)
        return proc.stdout.strip() if proc.returncode == 0 else None
    except subprocess.TimeoutExpired:
        return None
    finally:
        try:
            os.unlink(js_path)
        except OSError:
            pass


DOM_GEOMETRY_JS = r"""
JSON.stringify((() => {
  const rectOf = el => { const r = el.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; };
  const sx = window.screenX + (window.outerWidth - window.innerWidth);
  const sy = window.screenY + (window.outerHeight - window.innerHeight);
  // The challenge tiles live inside Google's reCAPTCHA iframe, not the page
  // document. Walk same-origin iframes (the google.com demo page qualifies;
  // a localhost page does not — its iframe is cross-origin).
  const pick = doc => {
    const tiles = [...doc.querySelectorAll('.rc-imageselect-tile')].map(rectOf);
    if (!tiles.length) return null;
    const instrEl = doc.querySelector('.rc-imageselect-desc-no-canonical, .rc-imageselect-desc, .rc-imageselect-instructions');
    const verifyEl = doc.querySelector('#recaptcha-verify-button');
    const reloadEl = doc.querySelector('#recaptcha-reload-button') || doc.querySelector('.rc-imageselect-refresh');
    return {
      tiles,
      verify: verifyEl ? rectOf(verifyEl) : null,
      reload: reloadEl ? rectOf(reloadEl) : null,
      instruction: instrEl ? rectOf(instrEl) : null,
      instructionText: instrEl ? instrEl.innerText : '',
    };
  };
  const shift = (r, dx, dy) => r ? {x: r.x + dx, y: r.y + dy, w: r.w, h: r.h} : null;
  function find(doc, dx, dy, depth) {
    const own = pick(doc);
    if (own) return {
      tiles: own.tiles.map(r => ({x: r.x + dx, y: r.y + dy, w: r.w, h: r.h})),
      verify: shift(own.verify, dx, dy), reload: shift(own.reload, dx, dy),
      instruction: shift(own.instruction, dx, dy),
      instructionText: own.instructionText,
    };
    if (depth > 3) return null;
    for (const f of doc.querySelectorAll('iframe')) {
      let d = null;
      try { d = f.contentDocument; } catch (e) { d = null; }
      if (!d) continue;
      const fr = f.getBoundingClientRect();
      const got = find(d, dx + fr.x, dy + fr.y, depth + 1);
      if (got) return got;
    }
    return null;
  }
  const grid = find(document, 0, 0, 0);
  const anchorEl = document.querySelector('.rc-anchor');
  const body = document.body ? document.body.innerText : '';
  return {
    viewport: {sx, sy},
    tiles: grid ? grid.tiles : [],
    verify: grid ? grid.verify : null,
    reload: grid ? grid.reload : null,
    instruction: grid ? grid.instruction : null,
    instructionText: grid ? grid.instructionText : '',
    anchor: anchorEl ? rectOf(anchorEl) : null,
    bodyText: body.slice(0, 4000),
    title: document.title,
  };
})())
"""


def dom_geometry(url_hint: str = "", tab: tuple[str, str] | None = None,
                 cdp_port: int | None = None) -> dict | None:
    raw = chrome_eval(DOM_GEOMETRY_JS, url_hint=url_hint, tab=tab, cdp_port=cdp_port)
    if not raw:
        return None
    try:
        # osascript prints the JSON string; it may already be an object string.
        data = json.loads(raw)
        if isinstance(data, str):
            data = json.loads(data)
        return data
    except json.JSONDecodeError:
        return None


class PixelMap:
    """Convert DOM screen points to pixels of the get_window_state screenshot.

    The window PNG includes a variable shadow margin, so the map is calibrated
    against a text box that appears both in the DOM and in OCR (the challenge
    instruction). Without that anchor we fall back to assuming a centred shadow.
    """

    def __init__(self, win: Window, snap: dict):
        self.win = win
        self.width = int(snap.get("screenshot_width") or 0)
        self.height = int(snap.get("screenshot_height") or 0)
        b = snap.get("window_bounds") or win.bounds or {}
        self.ox = float(b.get("x", 0))
        self.oy = float(b.get("y", 0))
        self.bw = float(b.get("w", b.get("width", 0)))
        self.bh = float(b.get("h", b.get("height", 0)))
        scale = float(snap.get("screenshot_scale") or 1.0)
        # Exact frame: the PNG is the window frame scaled by the reported capture
        # scale, with no shadow margin. Decide this BEFORE the downscale
        # normalization below, which would otherwise turn a shadowed PNG's
        # padding into 0 and make it look exact.
        self.exact_frame = bool(
            self.width and self.bw and self.height and self.bh
            and abs(self.width - self.bw * scale) <= 2
            and abs(self.height - self.bh * scale) <= 2
        )
        # If the capture was downscaled, the PNG's own size wins over the
        # reported capture scale (clicks are in PNG pixels).
        if self.width and self.bw and abs(self.width - self.bw * scale) > 2:
            scale = self.width / self.bw
        self.scale = scale
        self.pad_x = max(0.0, (self.width - self.bw * self.scale) / 2)
        self.pad_y = max(0.0, (self.height - self.bh * self.scale) / 2)

    def calibrate_on(self, screen_xy: tuple[float, float], ocr_xy: tuple[float, float]):
        """Set the offset so screen point `screen_xy` maps to OCR pixel `ocr_xy`."""
        self.pad_x = ocr_xy[0] - (screen_xy[0] - self.ox) * self.scale
        self.pad_y = ocr_xy[1] - (screen_xy[1] - self.oy) * self.scale

    def to_px(self, screen_x: float, screen_y: float) -> tuple[float, float]:
        return ((screen_x - self.ox) * self.scale + self.pad_x,
                (screen_y - self.oy) * self.scale + self.pad_y)

    def __repr__(self):
        return (f"PixelMap(scale={self.scale}, shot={self.width}x{self.height}, "
                f"bounds=({self.ox},{self.oy},{self.bw},{self.bh}), pad=({self.pad_x:.1f},{self.pad_y:.1f}))")


def norm_words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", text.lower())


def calibrate_map(win: Window, snap: dict, dom: dict, zero_pad: bool = False) -> PixelMap:
    """Pixel map: window PNG pixel -> screen point.

    A window capture is the same size as the window frame, so pixel = screen -
    window origin and PixelMap's own padding is 0. Only when the PNG carries a
    shadow margin (size != frame * scale) do we calibrate against the
    instruction text, which is anchored from OCR to the DOM rect.
    """
    pm = PixelMap(win, snap)
    instr = dom.get("instruction")
    png = snap.get("_png")
    if zero_pad or pm.exact_frame:
        pm.pad_x = pm.pad_y = 0.0
        log(f"pixel map (exact frame, no shadow pad): {pm}")
        return pm
    if instr and png and Path(png).exists():
        dom_words = norm_words(dom.get("instructionText") or "")
        if dom_words:
            boxes = ocr(png)
            best, best_hits = None, 0
            for b in boxes:
                hits = len(set(dom_words[:6]) & set(norm_words(b["text"])))
                if hits > best_hits:
                    best, best_hits = b, hits
            if best and best_hits >= 2:
                sx0 = dom["viewport"]["sx"] + instr["x"]
                sy0 = dom["viewport"]["sy"] + instr["y"]
                pm.calibrate_on((sx0, sy0), (best["x"], best["y"]))
                log(f"calibrated pixel map on instruction text {best['text'][:40]!r}: {pm}")
                return pm
    log(f"pixel map (uncalibrated fallback): {pm}")
    return pm


# --------------------------------------------------------------------------- tile classifier
def _pro_license() -> dict:
    """The activated Evil Twin Pro record from ~/.config/eviltwin/license.json (or {})."""
    import json as _json
    path = os.path.expanduser(os.environ.get("EVILTWIN_LICENSE") or "~/.config/eviltwin/license.json")
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = _json.load(fh)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def classify_tiles_openai(png: str, instruction: str, n: int) -> list[int]:
    api_key = os.environ.get("EVIL_TWIN_VISION_API_KEY") or ""
    base_env = (os.environ.get("EVIL_TWIN_VISION_BASE_URL") or "").rstrip("/")
    model_env = os.environ.get("EVIL_TWIN_VISION_MODEL") or ""
    if api_key:
        base = base_env or "https://api.openai.com/v1"
        model = model_env or "gpt-4.1-mini"
    else:
        lic = _pro_license()
        if lic.get("key"):
            # Pro: hosted Evil Twin Vision, no API key needed once `eviltwin license activate` ran.
            api_key = lic["key"]
            base = base_env or (str(lic.get("api_base") or "https://eviltwin.midnightdev.dev").rstrip("/") + "/v1")
            model = model_env or "evil-twin-vision"
        else:
            api_key = os.environ.get("OPENAI_API_KEY")
            if not api_key:
                raise SystemExit("grid challenge needs a Pro licence (`eviltwin license activate KEY`), EVIL_TWIN_VISION_API_KEY, or OPENAI_API_KEY (or pass --cells 1,2,3 --classifier manual)")
            base = base_env or "https://api.openai.com/v1"
            model = model_env or "gpt-4.1-mini"
    try:
        max_tokens = int(os.environ.get("EVIL_TWIN_VISION_MAX_TOKENS") or "1200")
    except ValueError:
        max_tokens = 1200
    data = base64.b64encode(Path(png).read_bytes()).decode()
    side = int(round(math.sqrt(n)))
    # Avoid the words reCAPTCHA/captcha: some models refuse the challenge on sight.
    prompt = (
        f"This image is a {side}x{side} grid of photos, numbered 1..{n} in reading order "
        f"(left to right, top to bottom). Task: \"{' '.join(instruction.split())}\". "
        f"Reply with ONLY JSON: {{\"cells\": [..]}} listing every tile number that matches the task. "
        "Use [] if none match."
    )
    body = {
        "model": model,
        "messages": [{
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{data}"}},
            ],
        }],
        "temperature": 0,
        "max_tokens": max_tokens,
    }
    req = urllib.request.Request(
        f"{base}/chat/completions", data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        payload = json.loads(resp.read())
    text = payload["choices"][0]["message"].get("content") or ""
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        log(f"vision model returned no JSON: {text[:200]!r}")
        return []
    try:
        parsed = json.loads(m.group(0))
    except json.JSONDecodeError:
        log(f"vision model returned bad JSON: {text[:200]!r}")
        return []
    cells = parsed.get("cells")
    if not isinstance(cells, list):
        log(f"vision model refused or answered oddly: {text[:200]!r}")
        return []
    picked = []
    for c in cells:
        try:
            value = int(c)
        except (TypeError, ValueError):
            continue
        if 1 <= value <= n:
            picked.append(value)
    return picked


# --------------------------------------------------------------------------- captcha state machine
def checkbox_checked(snap: dict) -> bool:
    """True when the AX checkbox reports a checked value (1/true/checked)."""
    el = find_ax(snap, r"I[’']m not a robot")
    if not el:
        return False
    val = str(el.get("value") or "").strip().lower()
    return val in ("1", "true", "checked", "on", "yes")


def read_state(snap: dict, png: str) -> str:
    text = ax_text(snap)
    if SUCCESS_RE.search(text):
        return "success"
    if INSTRUCTION_RE.search(text) or re.search(r"\bverify\b", text):
        # A challenge panel is open when AX/OCR sees the VERIFY button or the instruction.
        if re.search(r"\bVERIFY\b", text) or (png and any(
                re.search(r"select (all|each)", b["text"], re.I) for b in ocr(png))):
            if not re.search(r"I'm not a robot|I’m not a robot", text) or re.search(
                    r"select (all|each)", text, re.I):
                return "grid"
    if re.search(r"I[’']m not a robot", text, re.I):
        # The label stays after verification; the checkbox value tells them apart.
        return "checked" if checkbox_checked(snap) else "checkbox"
    if png and Path(png).exists():
        otext = ocr_text(png)
        if SUCCESS_RE.search(otext):
            return "success"
        if re.search(r"select (all|each)|\bVERIFY\b", otext, re.I):
            return "grid"
        if re.search(r"I[’']m not a robot", otext, re.I):
            return "checked" if checkbox_checked(snap) else "checkbox"
    return "unknown"


def click_checkbox(win: Window, snap: dict, png: str) -> bool:
    el = find_ax(snap, r"I[’']m not a robot")
    if el and el.get("element_index") is not None:
        log(f"clicking checkbox via AX element {el.get('element_index')}")
        win.click_element(el)
        return True
    # Pixel fallback: click the square just left of the OCR text.
    boxes = [b for b in ocr(png) if re.search(r"not a robot", b["text"], re.I)]
    if boxes:
        b = boxes[0]
        x, y = b["x"] - b["h"] * 0.9, b["cy"]
        if getattr(win, "delivery_mode", "background") == "foreground":
            pm = PixelMap(win, snap)
            x, y = x - pm.pad_x, y - pm.pad_y
        log(f"clicking checkbox by pixel near {x:.0f},{y:.0f}")
        win.click_xy(x, y)
        return True
    log("checkbox not found in AX or OCR")
    return False


def solve_grid(win: Window, snap: dict, png: str, args) -> bool:
    dom = dom_geometry(args.url_hint, getattr(args, "tab_binding", None),
                       getattr(args, "cdp_port", 0) or None) if args.use_chrome_js else None
    if not dom or not dom.get("tiles"):
        log("no DOM geometry (Chrome JS bridge unavailable?) — cannot locate tiles reliably")
        return False
    tiles = sorted(dom["tiles"], key=lambda r: (round(r["y"] / 20), r["x"]))
    n = len(tiles)
    instruction = dom.get("instructionText") or ""
    if not instruction:
        m = INSTRUCTION_RE.search(ocr_text(png))
        instruction = m.group(0) if m else ""
    log(f"grid: {n} tiles, instruction={instruction!r}")

    foreground = getattr(args, "click_mode", "background") == "foreground"
    pm = calibrate_map(win, snap, dom, zero_pad=foreground)
    # The crop addresses the screenshot PNG, so it must keep the shadow pad even
    # when clicks are delivered foreground.
    shot_pm = calibrate_map(win, snap, dom) if foreground else pm
    # Send only the challenge panel to the classifier, not the whole window.
    panel_png = png
    try:
        from PIL import Image
        sx, sy = dom["viewport"]["sx"], dom["viewport"]["sy"]
        xs, ys = [], []
        for r in tiles + [dom.get("instruction"), dom.get("verify")]:
            if not r:
                continue
            for (dx, dy) in ((0, 0), (r["w"], r["h"])):
                px, py = shot_pm.to_px(sx + r["x"] + dx, sy + r["y"] + dy)
                xs.append(px)
                ys.append(py)
        w_px = int(snap.get("screenshot_width") or 0) or None
        h_px = int(snap.get("screenshot_height") or 0) or None
        left, top = max(0, int(min(xs)) - 10), max(0, int(min(ys)) - 10)
        right = min(int(max(xs)) + 10, w_px) if w_px else int(max(xs)) + 10
        bottom = min(int(max(ys)) + 10, h_px) if h_px else int(max(ys)) + 10
        if right - left > 80 and bottom - top > 80:
            crop_path = str(Path(png).with_name("challenge-crop.png"))
            Image.open(png).crop((left, top, right, bottom)).save(crop_path)
            panel_png = crop_path
            log(f"classifier image: challenge panel crop {right-left}x{bottom-top} at ({left},{top})")
    except Exception as exc:  # PIL missing or crop impossible: fall back to the full window
        log(f"panel crop skipped ({type(exc).__name__}); sending the full window to the classifier")

    if args.cells:
        cells = [int(c) for c in args.cells.split(",") if c.strip()]
    elif args.classifier == "manual":
        raise SystemExit("--classifier manual needs --cells 1,2,3 (no vision provider call is made)")
    else:
        cells = classify_tiles_openai(panel_png, instruction, n)
    log(f"tiles to click: {cells}")
    if not cells:
        log("classifier returned no matching tiles; refreshing challenge instead of guessing")
        return False

    for cell in cells:
        if not 1 <= cell <= n:
            continue
        r = tiles[cell - 1]
        gx = dom["viewport"]["sx"] + r["x"] + r["w"] / 2
        gy = dom["viewport"]["sy"] + r["y"] + r["h"] / 2
        px, py = pm.to_px(gx, gy)
        log(f"click tile {cell} at png ({px:.0f},{py:.0f})")
        win.click_xy(px, py)
        time.sleep(args.click_pause)

    # VERIFY
    if dom.get("verify"):
        r = dom["verify"]
        px, py = pm.to_px(dom["viewport"]["sx"] + r["x"] + r["w"] / 2,
                          dom["viewport"]["sy"] + r["y"] + r["h"] / 2)
        log(f"click VERIFY at png ({px:.0f},{py:.0f})")
        win.click_xy(px, py)
    else:
        el = find_ax(snap, r"^VERIFY$|VERIFY")
        if el:
            log("click VERIFY via AX")
            win.click_element(el)
    time.sleep(args.step_pause)
    return True


def click_submit(win: Window, args) -> bool:
    snap = win.read()
    png = snap.get("_png")
    el = find_ax(snap, args.submit_label)
    if el and el.get("element_index") is not None:
        log(f"clicking submit {el.get('label')!r}")
        win.click_element(el)
        return True
    boxes = [b for b in ocr(png) if re.search(args.submit_label, b["text"], re.I)]
    if boxes:
        b = boxes[-1]
        log(f"clicking submit by OCR at ({b['cx']:.0f},{b['cy']:.0f})")
        win.click_xy(b["cx"], b["cy"])
        return True
    log(f"submit control matching {args.submit_label!r} not found")
    return False


def is_success(win: Window, snap: dict, png: str, args) -> bool:
    if SUCCESS_RE.search(ax_text(snap)):
        return True
    if args.use_chrome_js:
        js = "JSON.stringify({ok: /verification\\s+success/i.test(document.body.innerText)})"
        raw = chrome_eval(js, url_hint=args.url_hint, tab=getattr(args, "tab_binding", None),
                          cdp_port=getattr(args, "cdp_port", 0) or None)
        if raw and '"ok":true' in raw.lower().replace(" ", ""):
            return True
    if png and Path(png).exists() and SUCCESS_RE.search(ocr_text(png)):
        return True
    return False


def run(args) -> int:
    global _CDP_TARGET_ID, _CDP_WINDOW_X
    args.tab_binding = None
    if args.open:
        if args.cdp_port:
            # CDP: ask the running demo Chrome for a new tab (PUT is required by
            # Chrome). Quote the URL so a fragment (#step2) reaches Chrome too.
            dest = urllib.parse.quote(args.open, safe=":/")
            url = f"http://127.0.0.1:{args.cdp_port}/json/new?{dest}"
            try:
                req = urllib.request.Request(url, method="PUT")
                with urllib.request.urlopen(req, timeout=10) as resp:
                    tgt = json.loads(resp.read())
                _CDP_TARGET_ID = tgt.get("id") or None
                log(f"opened {args.open} in tab {str(tgt.get('id', ''))[:8]}")
            except (OSError, ValueError) as exc:
                log(f"could not open the tab over CDP: {exc}")
            time.sleep(3)
        else:
            before = chrome_tabs()
            log(f"opening {args.open}")
            subprocess.run(["open", "-a", "Google Chrome", args.open], check=False)
            time.sleep(3)
            # Bind the JS bridge to the tab this run just opened, not an older tab
            # that happens to match the URL hint.
            seen = {(w, t) for w, t, _ in before}
            for w, t, url in chrome_tabs():
                if (w, t) not in seen and args.url_hint.split("|")[0].lower() in url.lower():
                    args.tab_binding = (w, t)
                    log(f"Chrome tab for this run: window={w} tab={t} url={url}")
                    break

    win = find_window(args.title_regex, pid=args.pid, window_id=args.window_id)
    if args.cdp_port and win.bounds.get("x") is not None:
        _CDP_WINDOW_X = float(win.bounds["x"])
    win.keep_tmp = args.keep_screenshots or args.dry_run
    win.delivery_mode = args.click_mode
    pointer_before = pointer_pos()
    try:
        win.start(args.reduced_motion)
        deadline = time.time() + args.timeout
        solved_widget = False
        last_action = ""
        checkbox_clicks = 0

        while time.time() < deadline:
            snap = win.read()
            png = snap.get("_png") or ""
            if args.dry_run:
                print(json.dumps({
                    "window_title": snap.get("window_title"),
                    "state": read_state(snap, png),
                    "png": png,
                    "scale": snap.get("screenshot_scale"),
                    "png_size": [snap.get("screenshot_width"), snap.get("screenshot_height")],
                    "bounds": snap.get("window_bounds") or win.bounds,
                    "elements": len(snap.get("elements") or []),
                }, indent=2))
                return 0

            state = read_state(snap, png)
            log(f"state={state}")
            if state == "success":
                log("SUCCESS — page reads 'Verification Success... Hooray!'")
                report_pointer(pointer_before, args)
                return 0
            if state == "checkbox":
                if checkbox_clicks < 2:
                    click_checkbox(win, snap, png)
                    checkbox_clicks += 1
                    solved_widget = True
                    time.sleep(args.step_pause)
                    continue
                # Clicked twice and the AX value still doesn't say checked: try submitting.
                state = "checked"
            if state == "checked":
                solved_widget = True
                if last_action != "submitted" and click_submit(win, args):
                    last_action = "submitted"
                    time.sleep(args.submit_wait)
                    continue
                time.sleep(args.step_pause)
                continue
            if state == "grid":
                solved_widget = True
                ok = solve_grid(win, snap, png, args)
                if not ok:
                    # refresh challenge
                    dom = dom_geometry(args.url_hint, getattr(args, "tab_binding", None),
                                       getattr(args, "cdp_port", 0) or None) if args.use_chrome_js else None
                    if dom and dom.get("verify"):
                        click_submit_refresh(win, snap, dom, args)
                    time.sleep(args.step_pause)
                continue
            if state == "unknown":
                # Maybe the widget is ticked and we only need to submit.
                if solved_widget and last_action != "submitted":
                    if click_submit(win, args):
                        last_action = "submitted"
                        time.sleep(args.submit_wait)
                        continue
                time.sleep(args.step_pause)
                continue
        log("timed out before success")
        return 1
    finally:
        if not args.keep_session:
            win.end()
        else:
            win.cleanup()


def report_pointer(before: tuple[float, float] | None, args) -> float | None:
    """Print the real pointer movement during the whole run (should be 0 px)."""
    if before is None:
        log("pointer check skipped (could not read NSEvent.mouseLocation)")
        return None
    after = pointer_pos()
    if after is None:
        return None
    dx, dy = after[0] - before[0], after[1] - before[1]
    dist = math.hypot(dx, dy)
    log(f"real pointer delta: {dist:.2f} px (from {before[0]:.1f},{before[1]:.1f} to {after[0]:.1f},{after[1]:.1f})")
    if dist > 0.5 and not args.allow_pointer_move:
        log("WARNING: the real pointer moved during the run (someone moved it, or a click was not background)")
    return dist


def click_submit_refresh(win: Window, snap: dict, dom: dict, args):
    """Ask reCAPTCHA for a new challenge (refresh button bottom-right of the panel)."""
    pt = None
    reload_rect = dom.get("reload")
    if reload_rect and dom.get("viewport"):
        # DOM_GEOMETRY_JS walks same-origin iframes, where the reload button lives.
        pt = {"x": dom["viewport"]["sx"] + reload_rect["x"] + reload_rect["w"] / 2,
              "y": dom["viewport"]["sy"] + reload_rect["y"] + reload_rect["h"] / 2}
    if pt is None:
        js = r"""
        JSON.stringify((() => {
          const seen = [];
          const walk = doc => {
            const el = doc.querySelector('#recaptcha-reload-button') || doc.querySelector('.rc-imageselect-refresh');
            if (el) {
              const r = el.getBoundingClientRect();
              let dx = 0, dy = 0;
              for (const f of seen) {
                const fr = f.getBoundingClientRect();
                dx += fr.x; dy += fr.y;
              }
              return {x: window.screenX + (window.outerWidth - window.innerWidth) + dx + r.x + r.width/2,
                      y: window.screenY + (window.outerHeight - window.innerHeight) + dy + r.y + r.height/2};
            }
            for (const f of doc.querySelectorAll('iframe')) {
              let d = null;
              try { d = f.contentDocument; } catch (e) { d = null; }
              if (d) { seen.push(f); const got = walk(d); seen.pop(); if (got) return got; }
            }
            return null;
          };
          return walk(document);
        })())
        """
        raw = chrome_eval(js, url_hint=args.url_hint, tab=getattr(args, "tab_binding", None),
                          cdp_port=getattr(args, "cdp_port", 0) or None)
        if raw and raw != "null":
            try:
                pt = json.loads(raw)
            except json.JSONDecodeError:
                pt = None
    if pt:
        pm = calibrate_map(win, snap, dom,
                           zero_pad=(getattr(args, "click_mode", "background") == "foreground"))
        px, py = pm.to_px(pt["x"], pt["y"])
        win.click_xy(px, py)


def main(argv=None) -> int:
    global DEFAULT_SESSION
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--open", metavar="URL", help="open the URL in Chrome first")
    p.add_argument("--pid", type=int, help="Chrome pid")
    p.add_argument("--window-id", type=int, help="WindowServer window id (from blue_click.py windows)")
    p.add_argument("--title-regex", default=r"reCAPTCHA|Evil Twin|demo form|recaptcha",
                   help="title pattern to find the Chrome window when --pid/--window-id are omitted")
    p.add_argument("--url-hint", default="recaptcha|evil-twin|demo/page|127.0.0.1",
                   help="substring to pick the right Chrome tab for the JS bridge")
    p.add_argument("--session", default=DEFAULT_SESSION, help="cua-driver session label")
    p.add_argument("--reduced-motion", default="off", choices=["off", "on", "auto"])
    p.add_argument("--click-mode", default=os.environ.get("EVIL_TWIN_CLICK_MODE", "background"),
                   choices=["background", "foreground"],
                   help="cua-driver click delivery for this window. 'background' posts to the pid; "
                        "'foreground' posts a global event at the point (still leaves the pointer where it is) "
                        "when a window ignores pid-posted clicks")
    p.add_argument("--submit-label", default=r"Submit|Create account|Verify",
                   help="regex for the form's submit button")
    p.add_argument("--cells", help="manual tile numbers (1,4,7) for the grid; skips the vision model")
    p.add_argument("--classifier", default="auto", choices=["auto", "manual"],
                   help="auto: vision model; manual: requires --cells")
    p.add_argument("--click-pause", type=float, default=0.7, help="seconds between tile clicks")
    p.add_argument("--step-pause", type=float, default=1.6, help="seconds after each action")
    p.add_argument("--submit-wait", type=float, default=2.5, help="seconds to wait after Submit")
    p.add_argument("--timeout", type=float, default=110, help="overall timeout (captcha expires ~2 min)")
    p.add_argument("--no-chrome-js", dest="use_chrome_js", action="store_false",
                   help="do not use the Chrome JS bridge (AX/OCR only)")
    p.add_argument("--cdp-port", type=int, default=int(os.environ.get("EVIL_TWIN_CDP_PORT", "0") or 0),
                   help="Chrome remote-debugging port (CDP) to use instead of the JXA bridge — "
                        "works with a dedicated Chrome --user-data-dir profile")
    p.add_argument("--keep-session", action="store_true", help="leave the cua-driver session running")
    p.add_argument("--keep-screenshots", action="store_true",
                   help="keep the temporary window PNGs (they are deleted at exit by default)")
    p.add_argument("--allow-pointer-move", action="store_true",
                   help="do not warn when the real pointer moved during the run")
    p.add_argument("--dry-run", action="store_true", help="read and print the state; click nothing")
    args = p.parse_args(argv)
    if args.session:
        DEFAULT_SESSION = args.session
    try:
        return run(args)
    except CuaError as exc:
        log(f"cua-driver error: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
