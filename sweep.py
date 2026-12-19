"""Offline sweep of every synthetic input preset. Writes CSV to stdout."""

import csv
import sys

import benchmark as b


def main():
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(
        [
            "layout",
            "work_orders",
            "budget",
            "method",
            "events",
            "estimated_transcript_tokens",
            "supported_checks_of_4",
            "input_sha256",
        ]
    )
    for layout in b.LAYOUTS:
        for size in b.SIZES:
            for budget in b.BUDGETS:
                for m, d in b.compare(size, budget, layout, live=False)[
                    "methods"
                ].items():
                    out.writerow(
                        [
                            layout,
                            size,
                            budget,
                            m,
                            d["count"],
                            d["tokens"],
                            sum(d["coverage"]),
                            d["sha256"],
                        ]
                    )


if __name__ == "__main__":
    main()
