"""Fixed holdout protocol. Synthetic seeds 2027 and 4099, 1,000 events, 4K baseline budgets."""

import json
from pathlib import Path
import argparse
import swarm
import snap
from benchmark import ROOT, ask_savant

SEEDS = (2027, 4099)
FOLDER = ROOT / "results" / "holdout"
PROTOCOL = {
    "seeds": SEEDS,
    "events": 1000,
    "budget": 4096,
    "snap_threshold": 0.5,
    "savant_model": swarm.MODEL,
    "snap_model": snap.MODEL,
    "scope": "New random instances of the existing synthetic templates. One sample per method and seed.",
}


def save(path, value):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n")
    temporary.replace(path)


def run():
    FOLDER.mkdir(exist_ok=True)
    save(FOLDER / "protocol.json", PROTOCOL)
    for seed in SEEDS:
        rows, truth, docs = swarm.prepare(1000, 4096, seed)
        for mode, doc in docs.items():
            path = FOLDER / f"{seed}-{mode}.json"
            if path.exists():
                continue
            print("Savant", seed, mode, flush=True)
            data = swarm.payload(doc)
            data["stream"] = True
            answer, response, elapsed = ask_savant(data)
            result = {
                "seed": seed,
                "mode": mode,
                "sha256": doc["sha256"],
                "covered": doc["covered"],
                "answer": answer,
                "grade": swarm.grade(answer, doc["visible"], truth),
                "elapsed": elapsed,
                "usage": response.get("usage", {}),
            }
            save(path, result)
        # Verify every full-context Savant claim, without supplying the local labels.
        original = json.loads((FOLDER / f"{seed}-full.json").read_text())
        claims = original["answer"]["findings"]
        path = FOLDER / f"{seed}-snap.json"
        if not path.exists():
            questions = {}
            for i, c in enumerate(claims):
                a, b = c["earlier"], c["later"]
                questions[f"claim_{i}"] = {
                    "type": "noul",
                    "instructions": f"Does this cited pair on the SAME ticket prove the claimed problem? Reports on different tickets invalidate a claim. Applying a verified fix does not restart diagnosis. Definition: {swarm.QUERIES[c['kind']]} Claim: {c['reason']} Reports: {rows[a - 1]} {rows[b - 1]}",
                    "criteria": {
                        "true": "Both cited reports substantiate the issue on the same ticket.",
                        "false": "Different tickets or compatible reports.",
                    },
                }
            if questions:
                print("Snap", seed, len(questions), flush=True)
                response = snap.request_data(
                    {
                        "model": snap.MODEL,
                        "state": docs["full"]["text"],
                        "questions": questions,
                    }
                )
            else:
                response = {"answers": {}, "elapsed": 0, "input_tokens": 0}
            kept = [
                c
                for i, c in enumerate(claims)
                if response["answers"][f"claim_{i}"] >= 0.5
            ]
            response["grade"] = swarm.grade(
                {"findings": kept}, docs["full"]["visible"], truth
            )
            response["kept"] = len(kept)
            save(path, response)
    summary = []
    for seed in SEEDS:
        for mode in (*swarm.MODES, "snap"):
            r = json.loads((FOLDER / f"{seed}-{mode}.json").read_text())
            summary.append(
                {
                    "seed": seed,
                    "method": mode,
                    "elapsed": r["elapsed"],
                    **{
                        k: r["grade"][k]
                        for k in ("tp", "fp", "fn", "precision", "recall", "f1")
                    },
                }
            )
    save(FOLDER / "summary.json", summary)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    if parser.parse_args().live:
        run()
    else:
        print(json.dumps(PROTOCOL, indent=2))
