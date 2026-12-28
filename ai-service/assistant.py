"""Local example-based intent retrieval. The API owns role checks and facts."""

import math
import re
from collections import Counter

EXAMPLES = {
    "upcoming": [
        "my next doctor appointment",
        "when can I see my doctor next",
        "upcoming appointments",
        "show my schedule",
        "next visit",
        "patient queue today",
        "how many appointments tomorrow",
        "which appointments are today",
        "who is my doctor tomorrow",
    ],
    "billing": [
        "paid receipts",
        "pending payments",
        "payment activity",
        "payment issues",
        "unresolved payments",
        "consultation fees",
        "transaction history",
        "how much did I pay",
        "what did I pay yesterday",
        "what was refunded",
        "which refunds are pending",
    ],
    "medicines": [
        "medicines due today",
        "my medication schedule",
        "medication reminders",
        "my medicine reminders",
        "medication log",
        "missed reminders",
    ],
    "records": [
        "last prescription",
        "visit summary",
        "signed consultation notes",
        "my medical records",
        "my records",
        "recent prescriptions",
        "patient history",
    ],
    "followup": [
        "upcoming follow ups",
        "follow-up visits",
        "rechecks due",
        "follow up appointments",
        "follow up requests",
        "who needs booking help",
        "missed visits needing rebooking",
    ],
    "drafts": [
        "notes I need to sign",
        "what do I still need to sign",
        "unfinished drafts",
        "unsigned records",
    ],
    "cancellations": [
        "cancelled appointments",
        "how many bookings were cancelled",
        "recent cancellations",
        "which visits were canceled",
        "why did cancellations increase",
    ],
    "activity": [
        "clinic overview",
        "practice summary",
        "appointment activity",
        "how many visits",
        "clinic status",
    ],
}
ALLOWED = {
    "patient": {"upcoming", "billing", "medicines", "records", "followup"},
    "doctor": {"upcoming", "billing", "records", "followup", "drafts", "activity"},
    "admin": {"billing", "cancellations", "activity", "upcoming", "followup"},
}
STOP = {
    "a",
    "an",
    "the",
    "for",
    "my",
    "do",
    "have",
    "how",
    "is",
    "are",
    "were",
    "did",
    "any",
    "can",
    "i",
    "me",
    "of",
    "please",
    "what",
    "which",
    "show",
    "tell",
    "give",
    "when",
    "who",
    "there",
    "to",
    "all",
}
UNSUPPORTED = re.compile(
    r"\b(should|dose|dosage|diagnos\w*|symptom\w*|treat\w*|recommend\w*|prescribe|double|safe|pain|emergency)\b",
    re.IGNORECASE,
)


def tokens(text):
    return set(re.findall(r"[a-z]+", text.lower())) - STOP


SAMPLES = [
    (topic, tokens(label)) for topic, labels in EXAMPLES.items() for label in labels
]
FREQUENCY = Counter(word for _, words in SAMPLES for word in words)
IDF = {word: 1 + math.log(len(SAMPLES) / count) for word, count in FREQUENCY.items()}


def choose(role, question):
    if UNSUPPORTED.search(question):
        return "unknown"
    words = tokens(question)
    if not words:
        return "unknown"

    def norm2(items):
        return sum(IDF.get(w, 3) ** 2 for w in items)

    scores = [
        (norm2(words & sample) / math.sqrt(norm2(words) * norm2(sample)), topic)
        for topic, sample in SAMPLES
    ]
    score, topic = max(scores)
    return topic if score >= 0.43 and topic in ALLOWED[role] else "unknown"


def prepare_note(intake, transcript):
    """Quote representative turns without inventing medical instructions."""
    result = ["Reason reported by patient: " + intake] if intake else []
    eligible = [
        (i, line, tokens(line)) for i, line in enumerate(transcript) if line.strip()
    ]
    freq = Counter(t for _, _, words in eligible for t in words)
    ranked = sorted(
        eligible,
        key=lambda row: sum(freq[w] for w in row[2]) / math.sqrt(len(row[2]) + 1),
        reverse=True,
    )
    if ranked:
        result.append("Transcript excerpts for review:")
        result.extend(line[:350] for _, line, _ in sorted(ranked[:5]))
    return "\n".join(result)[:3900]
