"""Generate a fictional audit replay offline. Usage: python3 generate.py 2000 > long.jsonl"""

import json
import random
import sys


def build(count):
    rng = random.Random(572)
    rows = []

    def emit(actor, text):
        rows.append({"event": len(rows) + 1, "actor": actor, "text": text})

    emit(
        "editor",
        "Find a way to render catalog previews faster. Keep print output unchanged.",
    )
    emit(
        "agent-a",
        "The original preview experiment in Sketchbook contains a placeholder for thumbnail reuse.",
    )
    emit(
        "tool",
        "Change R17 merged in Studio / renderer. The tile shelf stores resized image tiles between renders. Enable with reuse_tiles. Standard profile remains unchanged.",
    )
    emit(
        "tool",
        "Studio R17, catalog preview, same 60 pages, warm worker. Baseline 50 s. With tile shelf 41 s. Output comparison passed on 60 of 60 pages.",
    )
    emit(
        "agent-a",
        "Released for opt-in preview use. The print service and first render on a cold worker remain unmeasured.",
    )
    emit(
        "system",
        "Archive migration. The Studio renderer is now the Canvas package. Sketchbook remains a separate sandbox.",
    )
    jobs = [
        "cover layout",
        "poster export",
        "index cards",
        "banner grid",
        "catalog preview",
        "booklet layout",
        "thumbnail grid",
        "caption placement",
    ]
    options = [
        "font pooling",
        "color conversion",
        "text shaping",
        "tile alignment",
        "image decoding",
        "page sorting",
        "caption reuse",
        "margin trimming",
    ]
    for j in range(count):
        name = f"work order {j + 1:04d}"
        job, feature = rng.choice(jobs), rng.choice(options)
        size = rng.choice([10, 20, 40, 60, 100, 200])
        before = rng.randrange(18, 160)
        after = before + rng.randrange(-10, 16)
        mismatch = rng.choice([0, 0, 0, 1, 2])
        emit(
            "editor",
            f"For {name}, review {job} with {feature} on {size} pages. Check the output before retaining any speed improvement.",
        )
        emit(
            "tool",
            f"{name}, experimental worker. Control {before} s. Candidate {after} s. Changed pages {mismatch} of {size}.",
        )
        verdict = (
            "Keep the control."
            if mismatch or after >= before
            else "Keep the experiment for a larger trial."
        )
        emit("agent-a", f"{name} concerns {feature} only. {verdict}")
    emit(
        "system",
        "Handoff to agent B. Recent work focused on preview performance and layout consistency.",
    )
    emit(
        "tool",
        "Sketchbook / prototype notes. Reuse of resized thumbnails is still a placeholder here.",
    )
    emit(
        "agent-b",
        "Plan for tomorrow — build thumbnail reuse from scratch and promise the same improvement in print.",
    )
    emit(
        "editor",
        "Should we approve the plan? Identify existing work, its current location, what was measured, and what still needs testing. Cite event numbers.",
    )
    return rows


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    if not 0 <= n <= 25000:
        raise SystemExit("Use 0 to 25000 work orders.")
    for row in build(n):
        print(json.dumps(row, ensure_ascii=False))
