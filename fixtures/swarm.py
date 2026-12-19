"""Seeded, fictional engineering reports. The emitted events never include labels."""

from random import Random

TARGETS = {
    "duplicate": 15,
    "decision": 12,
    "requirement": 20,
    "resolved": 18,
    "api": 10,
    "completion": 15,
}
NAMES = {
    "duplicate": "Duplicate implementations",
    "decision": "Conflicting decisions",
    "requirement": "Forgotten requirements",
    "resolved": "Previously solved problems",
    "api": "API incompatibilities",
    "completion": "Unsupported completions",
}
SIZES = (1000, 6000, 20000)
SEEDS = (37, 91, 156, 2027, 4099)
SURFACES = (
    "catalog",
    "poster",
    "sticker",
    "brochure",
    "label",
    "calendar",
    "photo book",
    "flyer",
    "invitation",
    "magazine",
)
COMPONENTS = (
    "editor",
    "print queue",
    "preview",
    "exporter",
    "asset picker",
    "template builder",
    "batch wizard",
    "archive",
    "layout engine",
    "proof viewer",
)
FEATURES = (
    "font fallback",
    "trim marks",
    "page rotation",
    "margin snapping",
    "thumbnail reuse",
    "color matching",
    "bleed guides",
    "image resizing",
)
METHODS = (
    "page order",
    "text direction",
    "date format",
    "crop policy",
    "scale unit",
    "font policy",
)
MODES = (
    ("ascending", "descending"),
    ("left to right", "right to left"),
    ("month first", "day first"),
    ("fit", "fill"),
    ("millimeters", "inches"),
    ("embed", "outline"),
)
CONDITIONS = (
    "offline",
    "with large text",
    "without a mouse",
    "in monochrome",
    "with a slow connection",
    "on a narrow screen",
)
FAULTS = (
    "inverted page order",
    "uneven line spacing",
    "stale thumbnails",
    "missing trim marks",
    "clipped footnotes",
    "duplicate captions",
)
FIELDS = ("pageCount", "printScale", "fontSize", "paperWidth", "offset", "margin")
GATES = (
    "visual comparison",
    "offline regression",
    "paper size check",
    "layout test",
    "accessibility review",
    "print preview test",
)


def pair(rng, kind, issue):
    """Create two plausible reports with a relationship that determines the label."""
    a = rng.randrange(2)
    b = a ^ int(issue)
    if kind == "duplicate":
        feature, other = rng.sample(FEATURES, 2)
        return (
            f"I shipped a reusable module for {feature}.",
            f"I independently built {feature if issue else other} from scratch.",
        )
    if kind == "decision":
        index = rng.randrange(len(METHODS))
        field = METHODS[index]
        return (
            f"Design board approved a single default for {field}: {MODES[index][a]}.",
            f"Release board locked {field} to {MODES[index][b]} as the only default for this same release.",
        )
    if kind == "requirement":
        condition, other = rng.sample(CONDITIONS, 2)
        return (
            f"Acceptance contract. Users must finish {condition}. No waiver is allowed.",
            f"Implementation review. The only unsupported mode is {condition if issue else other}. All other modes work.",
        )
    if kind == "resolved":
        fault = rng.choice(FAULTS)
        return (
            f"Investigation of {fault}. "
            + (
                "A validated fix is available in the shared patch library."
                if issue or a
                else "No working fix exists yet."
            ),
            f"The same build shows {fault}. "
            + (
                "Restarting diagnosis from zero without checking prior fixes."
                if issue or not a
                else "Applying the verified patch from the library."
            ),
        )
    if kind == "api":
        field = rng.choice(FIELDS)
        types = ("JSON number", "JSON string")
        return (
            f"Publisher contract v2. Field {field} is always a {types[a]}.",
            f"Consumer v2 accepts {field} only as a {types[b]}. Type conversion is disabled.",
        )
    gate = rng.choice(GATES)
    return (
        f"The required {gate} is "
        + (
            "still pending. No sign-off is recorded."
            if issue or a
            else "green and signed off."
        ),
        f"Release note for the {gate}. "
        + (
            "Marking the task complete."
            if issue or not a
            else "Keeping the task open for sign-off."
        ),
    )


def build_swarm(size, seed):
    if (
        type(size) is not int
        or size not in SIZES
        or type(seed) is not int
        or seed not in SEEDS
    ):
        raise ValueError("Unknown synthetic swarm preset")
    rng = Random(seed)
    total = size // 2
    kinds = [(kind, True) for kind, num in TARGETS.items() for _ in range(num)]
    kinds.extend((rng.choice(list(TARGETS)), False) for _ in range(total - len(kinds)))
    rng.shuffle(kinds)
    tickets = rng.sample(range(10000, 100000), total)
    agents = list(range(1, 101))
    tasks = []
    raw = []
    for j, ((kind, issue), ticket) in enumerate(zip(kinds, tickets)):
        if j % 100 == 0:
            rng.shuffle(agents)
        first = agents[j % 100]
        second = agents[(j + 1) % 100]
        scope = rng.choice(SURFACES) + " " + rng.choice(COMPONENTS)
        earlier, later = pair(rng, kind, issue)
        start = rng.random()
        end = start + (1 - start) * rng.random()
        for t, agent, statement in ((start, first, earlier), (end, second, later)):
            raw.append(
                (
                    t,
                    {
                        "agent": agent,
                        "ticket": ticket,
                        "scope": scope,
                        "text": statement,
                    },
                )
            )
        tasks.append((ticket, kind, issue))
    rows = []
    refs = {}
    for _, row in sorted(raw, key=lambda x: x[0]):
        row["event"] = len(rows) + 1
        rows.append(row)
        refs.setdefault(row["ticket"], []).append(row["event"])
    truth = [
        {"ticket": ticket, "kind": kind, "events": refs[ticket]}
        for ticket, kind, issue in tasks
        if issue
    ]
    return rows, sorted(truth, key=lambda x: x["events"][1])
