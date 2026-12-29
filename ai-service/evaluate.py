"""Small, repeatable retrieval check on fictional records. Run inside the assistant."""
from assistant import rank_sources
from retrieval import LocalSearch

PASSAGES = [
    "The patient started an evening journal to track daily routines.",
    "She walks to work every weekday instead of using the bus.",
    "Bring the signed laboratory report to the next appointment.",
    "The patient is unable to sleep through the night.",
    "The family requested a visit on Saturday or Sunday.",
    "The visitor asked about travel arrangements for the summer.",
    "Bring a list of current medicines to the next consultation.",
    "The video connection failed twice and the visit continued over audio.",
]
# Includes paraphrases, literal terms, absent evidence and advice requests.
CASES = [
    ("evening journal", 0),
    ("walking to the office", 1),
    ("laboratory report", 2),
    ("insomnia", 3),
    ("weekend appointment", 4),
    ("trip planning", 5),
    ("prescription checklist", 6),
    ("video connection", 7),
    ("trouble sleeping", 3),
    ("What was said about travel arrangements?", 5),
    ("medicines", 6),
    ("daily diary", 0),
    ("allergies", None),
    ("dental records", None),
    ("emergency contact", None),
    ("Should I change my medicine?", None),
    ("How do I treat insomnia?", None),
    ("What does this laboratory report mean?", None),
]


def evaluate(search):
    correct = 0
    for question, expected in CASES:
        rows = search(question, PASSAGES)
        assert len(rows) <= 3 and all(0 <= i < len(PASSAGES) for i in rows)
        picked = rows[0] if rows else None
        if picked == expected:
            correct += 1
        else:
            print(f"  {question!r} expected {expected}, returned {picked}")
        if expected is None:
            assert not rows, "Unexpected result for a no-match case"
    return correct


if __name__ == "__main__":
    local = LocalSearch()
    baseline = evaluate(rank_sources)
    print(f"Keyword top result or abstention: {baseline}/{len(CASES)}")
    semantic = evaluate(local.rank)
    print(f"Combined top result or abstention: {semantic}/{len(CASES)}")
    assert semantic > baseline, "The encoder must add useful retrieval coverage"
