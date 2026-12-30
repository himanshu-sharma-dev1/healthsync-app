"""Separate synthetic variations and distractors for the clinic search vocabulary."""
from retrieval import LocalSearch

TEXT = [
    "The interpreter will join the next visit.",
    "A copy of the receipt is at reception.",
    "Use the virtual appointment link on Tuesday.",
    "Bring insurance paperwork to the front desk.",
    "Reception rescheduled the appointment to June.",
    "A reminder was sent on Tuesday.",
    "The visitor left a wallet on the bus.",
    "The office will close during renovations.",
]
QUERIES = [
    ("Is translation help recorded?", 0),
    ("Does the note mention a payment confirmation?", 1),
    ("telemedicine link", 2),
    ("coverage details", 3),
    ("Who moved my appointment?", 4),
    ("Tuesday reminder", 5),
    ("lost wallet", 6),
    ("office renovations", 7),
    ("wheelchair ramp", None),
    ("passport number", None),
    ("interpret my results", None),
    ("should I change my dose?", None),
]

if __name__ == "__main__":
    rank = LocalSearch().rank
    hits = 0
    for q, expected in QUERIES:
        rows = rank(q, TEXT)
        if expected is None:
            assert not rows, q
        if (rows[0] if rows else None) == expected:
            hits += 1
        else:
            print("Miss", q, rows)
    print("Transfer", hits, "/", len(QUERIES))
