import json
import runpy
import threading
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from urllib.request import Request, urlopen
from urllib.error import HTTPError

et = runpy.run_path(str(Path(__file__).resolve().parents[1] / "bin/eviltwin"))


class PhoneSetup(unittest.TestCase):
    def test_first_saved_success(self):
        save = et["save_run"]
        with TemporaryDirectory() as d:
            save.__globals__["STATE_DIR"] = Path(d)
            marker = Path(d) / "activation.json"
            record = dict(id="a", ok=False, steps=[{}], finished="first", recipe="private")
            save(record)
            save(dict(record, ok=True, steps=[]))
            self.assertFalse(marker.exists())
            save(dict(record, ok=True), "console")
            save(dict(record, ok=True, finished="later"))
            self.assertEqual(json.loads(marker.read_text()), dict(activated=True,
                event="first_workflow_completed", source="console", finished="first"))

    def test_expiry(self):
        pair = et["Pairing"]()
        pair.until = 0
        self.assertIsNone(pair.redeem(pair.code))

    def test_private_binding(self):
        self.assertEqual(et["private_host"]("192.168.1.5"), "192.168.1.5")
        for host in ("0.0.0.0", "203.0.113.1"):
            with self.assertRaises(et["EviltwinError"]):
                et["private_host"](host)

    def test_console(self):
        pair = et["Pairing"]()
        handler = et["make_handler"](SimpleNamespace(state=lambda: {"ready": True}),
                                     "fixture", Path("."), pair)
        with et["ThreadingHTTPServer"](("127.0.0.1", 0), handler) as server:
            base = "http://%s:%s" % server.server_address
            thread = threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                request = Request(base + "/pair", method="POST", headers={"X-Pair-Code": pair.code})
                session = json.load(urlopen(request))["session"]
                with self.assertRaises(HTTPError) as err:
                    urlopen(request)
                self.assertEqual(err.exception.code, 410)
                state = Request(base + "/api/state", headers={"X-EvilTwin-Token": session})
                self.assertTrue(json.load(urlopen(state))["ready"])
                pair.expires = 0
                with self.assertRaises(HTTPError) as err:
                    urlopen(state)
                self.assertEqual(err.exception.code, 401)
            finally:
                server.shutdown()
                thread.join()
