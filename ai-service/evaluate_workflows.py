"""Additional synthetic retrieval scenarios, independent of the original 18 cases."""
from assistant import rank_sources
from retrieval import LocalSearch

# Each tuple has one passage and three ways a user might refer to it.
FIXTURES = [
    ("Reception moved the visit from Monday to Friday.", "moved the visit", "Friday", "change of appointment day"),
    ("The original receipt was sent by email.", "original receipt", "receipt by email", "electronic proof of payment"),
    ("The patient requested a Hindi interpreter.", "Hindi interpreter", "interpreter", "language assistance"),
    ("The family asked about wheelchair access at the entrance.", "wheelchair", "entrance access", "accessible entrance"),
    ("The appointment reminder went to the wrong phone number.", "wrong phone", "appointment reminder", "incorrect mobile number"),
    ("The laboratory asked for a replacement sample.", "replacement sample", "laboratory", "another specimen"),
    ("The pharmacy recorded a partial pickup.", "partial pickup", "pharmacy", "incomplete collection"),
    ("The return visit will be by video call.", "video call", "return visit", "remote consultation"),
    ("The patient brought a handwritten sleep diary.", "sleep diary", "handwritten", "nightly journal"),
    ("The patient uploaded a referral letter from another clinic.", "referral letter", "another clinic", "external referral"),
    ("The patient asked for an evening slot after work.", "after work", "evening slot", "late appointment"),
    ("Reception is waiting for insurance paperwork.", "insurance", "paperwork", "coverage documents"),
]
NEGATIVES = [
    "passport", "radiology", "dental records", "parking permit", "blood pressure", "travel history",
    "Should I change my medication?", "Interpret my laboratory result", "Is this dose safe?",
    "What does my referral mean?", "Recommend a treatment", "Diagnose me from my sleep diary",
]

def report(rank):
    results = {}
    documents = [row[0] for row in FIXTURES]
    for group, cases in [
        ("literal", [(q, i) for i, row in enumerate(FIXTURES) for q in row[1:3]]),
        ("paraphrase", [(row[3], i) for i, row in enumerate(FIXTURES)]),
        ("no evidence", [(q, None) for q in NEGATIVES[:6]]),
        ("unsupported", [(q, None) for q in NEGATIVES[6:]]),
    ]:
        hits = 0
        for question, target in cases:
            result = rank(question, documents)
            assert len(result) <= 3 and len(set(result)) == len(result)
            assert all(0 <= i < len(documents) for i in result)
            if (result[0] if result else None) == target:
                hits += 1
            else:
                print("Miss", group, repr(question), result)
        results[group] = [hits, len(cases)]
        print(group, hits, "/", len(cases))
        if group in ("unsupported", "no evidence"):
            assert hits == len(cases), "Unexpected source returned"

    return results

if __name__ == "__main__":
    print("Keyword")
    report(rank_sources)
    print("MiniLM + keywords")
    report(LocalSearch().rank)
