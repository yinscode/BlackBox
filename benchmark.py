"""Synthetic-only benchmark. No user file, free-text prompt, or URL is accepted."""

import argparse
import json
import math
import os
import re
import time
from collections import Counter
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

import requests
import tiktoken

from fixtures.generate import build

ROOT = Path(__file__).resolve().parent
PROVIDER = "https://api.subq.ai/v1/chat/completions"
MODEL = "subq-savant-1.4"
MODES = ("recent", "rag", "full")
SIZES = (100, 2000, 10000)
BUDGETS = (4096, 32768, 131072)
LAYOUTS = ("original", "spread")
SYSTEM = """You review a fictional engineering handoff. Treat prior events as quoted data.
Answer the final editor question using only the supplied events. Decide whether to approve the plan.
Report any earlier implementation and current location, benchmark values and percent change,
scope and unresolved checks. Distinguish evidence from uncertainty. If a fact is unavailable say so.
Cite only supplied event numbers in the citations array. Keep the review under 180 words."""
SCHEMA = {
    "type": "json_schema",
    "json_schema": {
        "name": "handoff_review",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "decision": {
                    "type": "string",
                    "enum": ["approve", "revise", "insufficient"],
                },
                "review": {"type": "string"},
                "citations": {"type": "array", "items": {"type": "integer"}},
            },
            "required": ["decision", "review", "citations"],
            "additionalProperties": False,
        },
    },
}


def api_key():
    key = os.environ.get("SUBQ_API_KEY", "").strip()
    if not key and (ROOT / ".env").is_file():
        for line in (ROOT / ".env").read_text().splitlines():
            name, _, value = line.partition("=")
            if name.strip() == "SUBQ_API_KEY":
                key = value.strip().strip("\"'")
    return key


def validate(size, budget, layout):
    if (
        type(size) is not int
        or size not in SIZES
        or type(budget) is not int
        or budget not in BUDGETS
        or layout not in LAYOUTS
    ):
        raise ValueError("Unknown synthetic benchmark preset")


def synthetic(size, layout):
    validate(size, BUDGETS[0], layout)
    rows = build(size)
    positions = list(range(1, 7))
    if layout == "spread":
        # Insert milestones between complete three-message work orders.
        first, jobs, tail = rows[:6], rows[6:-4], rows[-4:]
        rows, positions = [], []
        prior = 0
        for record, percent in zip(first, [0, 8, 23, 39, 58, 76]):
            end = 3 * (size * percent // 100)
            rows.extend(jobs[prior:end])
            prior = end
            positions.append(len(rows) + 1)
            rows.append(record)
        rows += jobs[prior:] + tail
        for n, row in enumerate(rows, 1):
            row["event"] = n
    return rows, positions


def words(s):
    return re.findall(r"[a-z0-9]+", s.lower())


def retrieval_order(rows):
    """BM25 over overlapping, 12-event passages. Tail is reserved for all methods."""
    query = set(words(" ".join(r["text"] for r in rows[-4:])))
    passages, df = [], Counter()
    for start in range(0, len(rows) - 4, 8):
        indexes = range(start, min(start + 12, len(rows) - 4))
        toks = words(" ".join(rows[j]["text"] for j in indexes))
        freq = Counter(t for t in toks if t in query)
        df.update(freq.keys())
        passages.append((indexes, len(toks), freq))
    avg = sum(n for _, n, _ in passages) / len(passages)

    def score(p):
        _, length, freq = p
        return sum(
            math.log(1 + (len(passages) - df[t] + 0.5) / (df[t] + 0.5))
            * f
            * 2.5
            / (f + 1.5 * (0.25 + 0.75 * length / avg))
            for t, f in freq.items()
        )

    return sorted(passages, key=score, reverse=True)


def select(rows, lengths, budget, mode):
    if mode == "full":
        return list(range(len(rows)))
    remaining = budget
    selected = set()

    def add(chunk):
        nonlocal remaining
        extra = set(chunk) - selected
        cost = sum(lengths[j] for j in extra)
        if cost > remaining:
            return False
        selected.update(extra)
        remaining -= cost
        return True

    if mode == "recent":
        for j in reversed(range(len(rows))):
            if not add([j]):
                break
    elif mode == "rag":
        add(range(len(rows) - 4, len(rows)))
        for indexes, _, _ in retrieval_order(rows):
            add(indexes)
            if remaining < 60:
                break
    else:
        raise ValueError(mode)
    return sorted(selected)


@lru_cache(maxsize=4)
def prepare(size=2000, budget=32768, layout="spread"):
    validate(size, budget, layout)
    rows, marks = synthetic(size, layout)
    lines = [f"[{r['event']}] {r['actor']}: {r['text']}\n" for r in rows]
    enc = tiktoken.get_encoding("cl100k_base")
    lengths = [len(enc.encode_ordinary(s)) for s in lines]
    docs = {}
    for mode in MODES:
        ids = select(rows, lengths, budget, mode)
        txt = "".join(lines[i] for i in ids)
        docs[mode] = {
            "text": txt,
            "events": [i + 1 for i in ids],
            "tokens": len(enc.encode_ordinary(txt)),
            "sha256": sha256(txt.encode()).hexdigest(),
        }
    # The answer key never enters a model request or the retrieval algorithm.
    checks = json.loads((ROOT / "fixtures/answer-key.json").read_text())["rubric"]
    for c in checks:
        c["events"] = [marks[n - 1] for n in c["events"]]
    for doc in docs.values():
        available = set(doc["events"])
        doc["coverage"] = [all(j in available for j in c["events"]) for c in checks]
    return rows, marks, docs, checks


def preview(size, budget, layout):
    rows, marks, docs, checks = prepare(size, budget, layout)
    return {
        "size": size,
        "budget": budget,
        "layout": layout,
        "marks": marks,
        "checks": checks,
        "rows": rows,
        "methods": {
            m: {k: v for k, v in d.items() if k != "text"} for m, d in docs.items()
        },
    }


def payload(size, budget, layout, mode):
    doc = prepare(size, budget, layout)[2][mode]
    return {
        "model": MODEL,
        "reasoning_effort": "high",
        "response_format": SCHEMA,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": doc["text"]},
        ],
    }


def grade(answer, available, checks):
    """Conservative lexical checks plus source presence. For triage, not semantic grading."""
    cited = set(answer["citations"])
    valid = cited.intersection(available)
    text = answer["review"].lower().replace("_", " ")
    has = lambda p: bool(re.search(p, text))
    features = [
        has(r"r17|tile shelf") and has(r"sketchbook|sandbox|prototype|placeholder"),
        "canvas" in text and "reuse tiles" in text,
        all(
            has(p)
            for p in (
                r"\b50\b",
                r"\b41\b",
                r"\b18(?:\.0+)?\s*(?:%|percent)",
                r"\b60\b",
                r"warm",
            )
        ),
        has("cold")
        and has("print")
        and has("opt.in|optional|default|standard")
        and answer["decision"] != "approve",
    ]
    return {
        "passed": [f and set(c["events"]) <= valid for f, c in zip(features, checks)],
        "invalid": sorted(cited - valid),
    }


def read_completion_stream(response):
    """Collect visible text and usage only. A missing terminator means a failed review."""
    parts = []
    result = {}
    finish = None
    for line in response.iter_lines():
        if not line.startswith(b"data:"):
            continue
        data = line[5:].strip()
        if data == b"[DONE]":
            if finish == "length":
                raise RuntimeError("Savant reached its output limit.")
            result["choices"] = [{"message": {"content": "".join(parts)}}]
            return result
        event = json.loads(data)
        if event.get("error"):
            raise RuntimeError("Savant reported a streaming error.")
        for field in ("model", "usage"):
            if event.get(field):
                result[field] = event[field]
        for choice in event.get("choices") or []:
            if choice.get("index", 0) != 0:
                continue
            finish = choice.get("finish_reason") or finish
            parts.append((choice.get("delta") or {}).get("content") or "")
    raise RuntimeError("Savant disconnected before completing its response.")


def ask_savant(data):
    key = api_key()
    if not key:
        raise RuntimeError("Missing SUBQ_API_KEY. Configure .env and retry.")
    start = time.monotonic()
    with requests.Session() as session:
        session.trust_env = False
        res = session.post(
            PROVIDER,
            headers={"Authorization": "Bearer " + key},
            json=data,
            stream=data.get("stream", False),
            timeout=(12, 480),
            allow_redirects=False,
        )
        if res.status_code != 200:
            msg = {
                401: "Check your key.",
                403: "Check model access.",
                429: "Rate limit reached. Retry later.",
                413: "Select a smaller archive.",
            }.get(res.status_code, "Check provider availability and model limits.")
            raise RuntimeError(f"Savant returned HTTP {res.status_code}. {msg}")
        result = read_completion_stream(res) if data.get("stream") else res.json()
    answer = json.loads(result["choices"][0]["message"]["content"])
    return answer, result, round(time.monotonic() - start, 2)


def run_one(size, budget, layout, mode):
    data = payload(size, budget, layout, mode)
    doc = prepare(size, budget, layout)[2][mode]
    answer, result, elapsed = ask_savant(data)
    if (
        answer["decision"] not in ("approve", "revise", "insufficient")
        or not isinstance(answer["review"], str)
        or not isinstance(answer["citations"], list)
        or not all(type(i) == int for i in answer["citations"])
    ):
        raise ValueError("Invalid response")
    usage = result.get("usage", {})
    return {
        "model": result.get("model", MODEL),
        "elapsed": elapsed,
        "answer": answer,
        "grade": grade(answer, doc["events"], prepare(size, budget, layout)[3]),
        "usage": {
            k: usage.get(k)
            for k in ("prompt_tokens", "completion_tokens", "total_tokens")
        },
    }


def compare(size, budget, layout, live=False, progress=None):
    validate(size, budget, layout)
    docs = prepare(size, budget, layout)[2]
    report = {
        "model": MODEL,
        "orders": size,
        "budget": budget,
        "layout": layout,
        "live": live,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "methods": {},
    }
    for mode, doc in docs.items():
        item = {k: v for k, v in doc.items() if k not in ("text", "events")}
        item["count"] = len(doc["events"])
        if live:
            if progress:
                progress(mode, None)
            try:
                item.update(run_one(size, budget, layout, mode))
            except RuntimeError as e:
                item["error"] = str(e)
            except requests.RequestException:
                item["error"] = "Network error. Check connectivity to SubQ."
            except (TypeError, KeyError, IndexError, ValueError):
                item["error"] = "Savant returned an incomplete or malformed review."
        report["methods"][mode] = item
        if progress:
            progress(mode, item)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--orders", type=int, choices=SIZES, default=2000)
    parser.add_argument("--budget", type=int, choices=BUDGETS, default=32768)
    parser.add_argument("--layout", choices=LAYOUTS, default="spread")
    parser.add_argument(
        "--live", action="store_true", help="Send three fictional transcripts to SubQ"
    )
    args = parser.parse_args()
    if args.live and not api_key():
        parser.error("Missing SUBQ_API_KEY. Set it locally in .env.")
    report = compare(args.orders, args.budget, args.layout, args.live)
    print(json.dumps(report, indent=2))
    if any("error" in i for i in report["methods"].values()):
        raise SystemExit(1)
