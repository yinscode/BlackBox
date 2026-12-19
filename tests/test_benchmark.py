import json
import threading
import unittest
from unittest.mock import Mock, patch

import requests

import benchmark as bb
import server

PRESET = (2000, 32768, "spread")


class BenchTest(unittest.TestCase):
    def test_protocol(self):
        rows, marks, docs, checks = bb.prepare(*PRESET)
        self.assertEqual(len(rows), 6010)
        self.assertEqual(marks, [1, 482, 1383, 2344, 3485, 4566])
        for method, d in docs.items():
            self.assertEqual(d["events"], sorted(set(d["events"])))
            self.assertEqual(d["events"][-4:], [6007, 6008, 6009, 6010])
            if method != "full":
                self.assertLessEqual(d["tokens"], 32768)
            req = bb.payload(*PRESET, method)
            self.assertEqual(req["model"], bb.MODEL)
            self.assertEqual(req["messages"][1]["content"], d["text"])
            self.assertNotIn(checks[0]["point"], json.dumps(req))
            self.assertNotIn("18%", d["text"])
        self.assertEqual(docs["recent"]["coverage"], [False] * 4)
        self.assertEqual(docs["rag"]["coverage"], [True] * 4)
        self.assertEqual(docs["full"]["coverage"], [True] * 4)

    def test_original_and_spread(self):
        original, positions = bb.synthetic(100, "original")
        self.assertEqual(original, bb.build(100))
        self.assertEqual(positions, list(range(1, 7)))
        changed, ids = bb.synthetic(100, "spread")
        self.assertEqual(
            [changed[i - 1]["text"] for i in ids], [e["text"] for e in original[:6]]
        )
        for d in bb.prepare(100, 32768, "original")[2].values():
            self.assertEqual(d["events"], list(range(1, 311)))

    def test_grading_requires_support(self):
        check = bb.prepare(*PRESET)[3]
        answer = {
            "decision": "revise",
            "review": "R17 tile shelf, Sketchbook prototype. Canvas reuse_tiles. Warm 60 pages 50 to 41 seconds, 18%. Optional, print and cold untested.",
            "citations": [482, 1383, 2344, 3485, 4566],
        }
        self.assertEqual(
            bb.grade(answer, answer["citations"], check)["passed"], [True] * 4
        )
        bad = bb.grade(answer, [482, 1383, 4566], check)
        self.assertEqual(bad["passed"], [True, True, False, False])
        self.assertEqual(bad["invalid"], [2344, 3485])

    def test_offline_never_calls_provider(self):
        with patch("benchmark.requests.Session.post", side_effect=AssertionError()):
            results = bb.compare(*PRESET)
            self.assertNotIn("grade", results["methods"]["full"])

    def test_unconfigured(self):
        with (
            patch("benchmark.api_key", return_value=""),
            patch("benchmark.requests.Session.post") as p,
        ):
            self.assertRaises(RuntimeError, bb.run_one, *PRESET, "full")
            p.assert_not_called()

    def test_mock_provider(self):
        fake = Mock(status_code=200)
        fake.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "decision": "insufficient",
                                "review": "Need more evidence",
                                "citations": [],
                            }
                        )
                    }
                }
            ],
            "usage": {"prompt_tokens": 1234},
        }
        with (
            patch("benchmark.api_key", return_value="mock-only"),
            patch("benchmark.requests.Session.post", return_value=fake) as send,
        ):
            report = bb.compare(*PRESET, live=True)
            self.assertEqual(send.call_count, 3)
            for m, c in zip(bb.MODES, send.call_args_list):
                self.assertEqual(c.args[0], bb.PROVIDER)
                self.assertFalse(c.kwargs["allow_redirects"])
                self.assertEqual(c.kwargs["json"], bb.payload(*PRESET, m))
                self.assertEqual(report["methods"][m]["usage"]["prompt_tokens"], 1234)
            self.assertNotIn("mock-only", json.dumps(report))

    def test_no_leak_on_errors(self):
        with (
            patch("benchmark.api_key", return_value="fake"),
            patch(
                "benchmark.requests.Session.post",
                side_effect=[
                    Mock(status_code=401),
                    requests.Timeout("PRIVATE"),
                    Mock(status_code=200, json=Mock(return_value={})),
                ],
            ),
        ):
            report = bb.compare(*PRESET, live=True)
            self.assertNotIn("PRIVATE", json.dumps(report))
            self.assertTrue(all("error" in r for r in report["methods"].values()))


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = server.ThreadingHTTPServer(("127.0.0.1", 0), server.App)
        cls.url = "http://127.0.0.1:" + str(cls.s.server_port)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.s.server_close()

    def test_boundary(self):
        h = {"Origin": self.url, "X-BlackBox": "synthetic"}
        path = self.url + "/api/run?size=2000&budget=32768&layout=spread"
        with patch("server.api_key", return_value=""), patch("server.work") as run:
            self.assertEqual(requests.post(path, headers=h).status_code, 409)
            self.assertEqual(
                requests.post(path, headers=h, data="not allowed").status_code, 400
            )
            self.assertEqual(
                requests.post(path + "&prompt=other", headers=h).status_code, 400
            )
            self.assertEqual(
                requests.post(
                    path, headers=dict(h, Origin="http://elsewhere.test")
                ).status_code,
                403,
            )
            self.assertEqual(
                requests.post(path, headers=dict(h, Host="unrelated.test")).status_code,
                403,
            )
            run.assert_not_called()
        self.assertIn(
            "connect-src 'none'",
            requests.get(self.url + "/local").headers["Content-Security-Policy"],
        )
        for p in ["/.env", "/fixtures/answer-key.json", "/benchmark.py", "/.local/"]:
            self.assertEqual(requests.get(self.url + p).status_code, 404)

    def test_swarm_boundary(self):
        headers = {"Origin": self.url, "X-BlackBox": "synthetic"}
        path = self.url + "/api/swarm/run?size=6000&budget=32768&seed=37"
        with patch("server.api_key", return_value=""), patch("server.work") as run:
            self.assertEqual(requests.post(path, headers=headers).status_code, 409)
            self.assertEqual(
                requests.post(path, headers=headers, data="private").status_code, 400
            )
            self.assertEqual(requests.post(path).status_code, 403)
            for extra in ("&prompt=data", "&seed=37", "&file=", "&url=test"):
                self.assertEqual(
                    requests.post(path + extra, headers=headers).status_code, 400
                )
            run.assert_not_called()
        for route in ("inputs", "preview"):
            self.assertEqual(
                requests.get(
                    path.replace("/run?", "/" + route + "?") + "&file=private"
                ).status_code,
                400,
            )

    def test_invalid_preset(self):
        self.assertEqual(
            requests.get(
                self.url + "/api/preview?size=2000&budget=32768&layout=other"
            ).status_code,
            400,
        )


if __name__ == "__main__":
    unittest.main()
