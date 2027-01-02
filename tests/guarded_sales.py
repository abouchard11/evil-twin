"""Opt-in AppKit trial. Default simulates the handoff. --physical requires a real unplug."""
import argparse
import csv
import json
import os
from pathlib import Path
import re
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]


def verify(folder, physical):
    events = (folder / "events").read_text()
    trace = (folder / "trace").read_text()
    record, = (folder / "runs").glob("*.json")
    run = json.loads(record.read_text())
    assert run["ok"] and len(run["steps"]) == 2
    lines = [line.split(maxsplit=2) for line in trace.splitlines() if "-salestrial-" in line and line[0].isdigit()]
    assert {line[0] for line in lines} == {run["id"]}
    spans = {}
    overlaps = 0
    for _, stamp, action in lines:
        if action in ("OCR start", "OCR end", "AX start", "AX end"):
            spans[action] = float(stamp)
        if action.startswith("matches "):
            if max(spans["OCR start"], spans["AX start"]) < min(spans["OCR end"], spans["AX end"]):
                overlaps += 1
            spans.clear()
    assert overlaps >= 2 and trace.count("matches OCR=1 AX=0") >= 3
    positions = re.findall(r"candidate Select 4827 y=([0-9.]+)", trace)
    assert len(set(positions)) >= 2
    assert trace.index("rejected stale target") < trace.index("press Select 4827 result=0")
    code, = re.findall(r"code (\d{6}) displays ", events)
    assert re.findall(r"action (.*)", events) == ["Select 4827", "Export " + code]
    assert not (folder / "failed").exists()
    if physical:
        displays = re.findall(r"scene \[([^\]]+)\]", trace)
        assert "," in displays[0] and "," not in displays[-1]
        assert trace.rindex("scene ") < trace.index("candidate Export " + code)
        assert re.search(r"code " + code + r" displays \[\d+\]", events)
    with (folder / "sales.csv").open() as f:
        assert list(csv.reader(f)) == [["id", "amount", "code"], ["4827", "185.00", code]]
    print(run["id"], "overlapping reads", overlaps, "export", code, "PASS")


def trial(folder, physical):
    folder.mkdir(parents=True)
    app = folder / "SalesTrial"
    subprocess.run(["swiftc", ROOT / "demo/SalesTrial.swift", "-o", app], check=True)
    recipe = folder / "sales.json"
    recipe.write_text(json.dumps({"name": "salestrial", "target": {}, "steps": [
        {"guarded_press": {"label": "Select 4827", "seconds": 15}},
        {"guarded_press": {"label": "Export", "six_digit_suffix": True, "seconds": 240 if physical else 15}}
    ]}))
    with (folder / "events").open("w") as events, (folder / "trace").open("w") as trace:
        proc = subprocess.Popen([app, folder] + ([] if physical else ["--simulate"]), stdout=events)
        try:
            for _ in range(100):
                if (folder / "wid").exists():
                    break
                time.sleep(.1)
            subprocess.run([ROOT / "bin/eviltwin", "run", recipe, "--pid", str(proc.pid),
                            "--window-id", (folder / "wid").read_text()], stdout=trace,
                           env=dict(os.environ, EVILTWIN_STATE=str(folder)), check=True)
            time.sleep(2)
        finally:
            (folder / "stop").touch()
            proc.wait(timeout=10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--physical", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    if not args.verify_only:
        trial(args.folder.resolve(), args.physical)
    verify(args.folder.resolve(), args.physical)
