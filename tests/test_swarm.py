"""No paid inference. All test requests are captured locally."""

import json
import unittest
from collections import Counter
from unittest.mock import Mock, patch

import tiktoken

import benchmark
import swarm

PRESET = (6000, 32768, 37)


class SwarmTest(unittest.TestCase):
    def test_all_generators(self):
        for n in swarm.SIZES:
            for seed in swarm.SEEDS:
                rows, truth = swarm.build_swarm(n, seed)
                self.assertEqual(Counter(t["kind"] for t in truth), swarm.TARGETS)
                self.assertEqual(
                    Counter(r["agent"] for r in rows),
                    {i: n // 100 for i in range(1, 101)},
                )
                self.assertEqual(set(Counter(r["ticket"] for r in rows).values()), {2})
                self.assertEqual(len({t["ticket"] for t in truth}), 90)
                for t in truth:
                    a, b = [rows[i - 1] for i in t["events"]]
                    self.assertLess(a["event"], b["event"])
                    self.assertNotEqual(a["agent"], b["agent"])
                    self.assertEqual(a["ticket"], b["ticket"])
                    self.assertEqual(t["ticket"], a["ticket"])
                    self.assertEqual(a["scope"], b["scope"])

    def test_views(self):
        rows, truth, docs = swarm.prepare(*PRESET)
        tokenizer = tiktoken.get_encoding("cl100k_base")
        for mode, d in docs.items():
            self.assertEqual(d["tokens"], len(tokenizer.encode_ordinary(d["text"])))
            if mode != "full":
                self.assertLessEqual(d["tokens"], PRESET[1])
            events = sorted(d["visible"])
            self.assertEqual(
                events,
                [int(line[1 : line.index("]")]) for line in d["text"].splitlines()],
            )
            if mode == "recent":
                self.assertEqual(events, list(range(events[0], PRESET[0] + 1)))
            if mode == "rag":
                self.assertEqual(
                    set(Counter(rows[i - 1]["ticket"] for i in events).values()), {2}
                )
            all_answers = {
                "findings": [
                    {
                        "kind": t["kind"],
                        "earlier": t["events"][0],
                        "later": t["events"][1],
                        "reason": "test",
                    }
                    for t in truth
                ]
            }
            self.assertEqual(
                swarm.grade(all_answers, d["visible"], truth)["tp"], d["covered"]
            )
        self.assertEqual([d["covered"] for d in docs.values()], [10, 44, 90])
        self.assertEqual(swarm.compare(*PRESET)["full_only"], 39)

    def test_small_control_and_no_inference(self):
        with patch("swarm.ask_savant") as ask:
            d = swarm.compare(1000, 32768, 91)["methods"]
            self.assertEqual(len({v["sha256"] for v in d.values()}), 1)
            for item in d.values():
                self.assertEqual(item["covered"], 90)
                self.assertNotIn("grade", item)
            ask.assert_not_called()

    def test_grade(self):
        truth = [{"kind": "decision", "ticket": 65, "events": [3, 8]}]
        good = {"kind": "decision", "earlier": 3, "later": 8, "reason": "test"}
        bad = [
            good,
            dict(good, kind="api"),
            dict(good, earlier=8, later=3),
            dict(good, later=9),
        ]
        g = swarm.grade({"findings": [good, *bad]}, {3, 8}, truth)
        self.assertEqual(
            (g["tp"], g["fp"], g["fn"], g["precision"], g["recall"]), (1, 4, 0, 0.2, 1)
        )
        self.assertEqual(swarm.grade({"findings": [good]}, {8}, truth)["tp"], 0)
        self.assertIsNone(swarm.grade({"findings": []}, {8}, truth)["precision"])

    def test_live_request_boundary(self):
        reply = Mock(status_code=200)
        reply.json.return_value = {
            "choices": [{"message": {"content": json.dumps({"findings": []})}}]
        }
        reply.iter_lines.return_value = [
            b"data: "
            + json.dumps(
                {"choices": [{"delta": {"content": json.dumps({"findings": []})}}]}
            ).encode(),
            b"data: [DONE]",
        ]
        with (
            patch("benchmark.api_key", return_value="fake-only"),
            patch("benchmark.requests.Session.post", return_value=reply) as send,
        ):
            report = swarm.compare(*PRESET, live=True)
        self.assertEqual(send.call_count, 3)
        expected = swarm.inputs(*PRESET)
        for mode, call in zip(swarm.MODES, send.call_args_list):
            self.assertEqual(call.args[0], benchmark.PROVIDER)
            self.assertFalse(call.kwargs["allow_redirects"])
            body = call.kwargs["json"]
            self.assertEqual(call.kwargs["stream"], mode == "full")
            self.assertEqual(expected[mode], body)
            self.assertEqual(body["model"], benchmark.MODEL)
            self.assertNotIn("targets", json.dumps(body))
            self.assertNotIn("fake-only", json.dumps(body))
            self.assertEqual(body["messages"][0]["content"], swarm.SYSTEM)
            self.assertEqual(report["methods"][mode]["grade"]["fn"], 90)

    def test_failed_call_is_unscored(self):
        with patch("swarm.ask_savant", return_value=({"findings": "x"}, {}, 1)):
            for item in swarm.compare(*PRESET, live=True)["methods"].values():
                self.assertIn("error", item)
                self.assertNotIn("grade", item)

    def test_streamed_completion(self):
        res = Mock()

        def event(payload):
            return b"data: " + json.dumps(payload).encode()

        res.iter_lines.return_value = [
            b": ping",
            b"",
            event(
                {
                    "model": "test",
                    "choices": [{"delta": {"content": None, "reasoning": "DUMMY"}}],
                }
            ),
            event({"choices": [{"delta": {"content": "abc"}}]}),
            event(
                {"choices": [{"delta": {"content": "def"}, "finish_reason": "stop"}]}
            ),
            event({"choices": [], "usage": {"total_tokens": 12}}),
        ]
        with self.assertRaises(RuntimeError):
            benchmark.read_completion_stream(res)
        res.iter_lines.return_value.append(b"data: [DONE]")
        result = benchmark.read_completion_stream(res)
        self.assertEqual(result["model"], "test")
        self.assertEqual(result["usage"], {"total_tokens": 12})
        self.assertEqual(result["choices"][0]["message"]["content"], "abcdef")
        self.assertNotIn("DUMMY", json.dumps(result))
        res.iter_lines.return_value = [
            event({"choices": [{"finish_reason": "length"}]}),
            b"data: [DONE]",
        ]
        with self.assertRaises(RuntimeError):
            benchmark.read_completion_stream(res)
