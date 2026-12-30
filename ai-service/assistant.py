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
        "which payments are outstanding",
        "do I owe any money",
        "where are my invoices",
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
        "which medicines did I mark taken today",
        "what recorded medicines did I take",
        "what have I logged as taken",
        "what did I skip yesterday",
        "which reminders did I skip",
        "medicines marked skipped",
        "which pills were marked taken today",
    ],
    "records": [
        "last prescription",
        "prescription at my last consultation",
        "what was prescribed at my last visit",
        "which medicines were prescribed",
        "visit summary",
        "signed consultation notes",
        "my medical records",
        "my records",
        "recent prescriptions",
        "patient history",
    ],
    "instructions": [
        "my latest instructions",
        "last visit instructions",
        "what were my instructions",
        "show my doctor's instructions",
    ],
    "labs": [
        "my lab results",
        "which test reports are ready",
        "lab handoffs",
        "reports waiting for my review",
        "pending lab orders",
        "released reports",
    ],
    "pickup": [
        "prescription pickup",
        "pharmacy handoffs",
        "medicine pickup status",
        "is my medication ready for collection",
        "which prescriptions have not been collected",
    ],
    "intake": [
        "how do I prepare my visit note",
        "help me start a visit",
        "prepare my intake",
    ],
    "booking": [
        "how do I book an appointment",
        "find a doctor",
        "help me book a visit",
        "book a doctor",
    ],
    "openings": [
        "which doctors are available tomorrow afternoon",
        "doctors available today",
        "who is free today",
        "is dr free tomorrow after pm",
        "is dr available tomorrow",
        "doctor availability",
        "who has openings tomorrow",
        "appointment openings",
        "available appointments today",
        "find a slot with",
        "available slots",
        "open appointments tomorrow morning",
        "speaking doctors available today",
    ],
    "join": [
        "join a video call",
        "how do I join a visit",
        "open my consultation room",
        "start video consultation",
    ],
    "preferences": [
        "change reminder settings",
        "turn off reminders",
        "set my quiet hours",
        "change notification preferences",
    ],
    "followup": [
        "upcoming follow ups",
        "follow-up visits",
        "rechecks due",
        "follow up appointments",
        "when is my next follow-up",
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
    "replies": [
        "which conversations need a reply",
        "messages awaiting my response",
        "who is waiting for my reply",
        "messages I have not answered",
        "unanswered messages",
    ],
    "reports": [
        "wait times and no-shows today",
        "average wait time",
        "how long did patients wait",
        "missed appointment rate",
        "no show rates",
        "clinic report",
        "practice report",
    ],
}
ALLOWED = {
    "patient": {
        "upcoming",
        "labs",
        "pickup",
        "billing",
        "medicines",
        "records",
        "followup",
        "instructions",
        "booking",
        "openings",
        "intake",
        "join",
        "preferences",
        "replies",
    },
    "doctor": {
        "upcoming",
        "labs",
        "pickup",
        "billing",
        "records",
        "followup",
        "drafts",
        "replies",
        "activity",
        "reports",
    },
    "admin": {
        "billing",
        "cancellations",
        "activity",
        "upcoming",
        "labs",
        "pickup",
        "followup",
        "reports",
    },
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
    r"\b(should|dose|dosage|diagnos\w*|symptom\w*|treat\w*|recommend\w*|prescribe|double|safe|pain|emergency|interpret(?!ers?\b)\w*|mean|normal|dangerous|interaction\w*)\b",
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
    # A question about an existing signature can retrieve the original text.
    question = re.sub(
        r"\bwhat did (?:my |the )?(?:doctor|clinician) prescribe\b",
        "prescription", question, flags=re.IGNORECASE,
    )
    if UNSUPPORTED.search(question) or re.search(
        r"\b(?:stop|start|change|increase|decrease|replace|take)\s+(?:taking\s+)?(?:my |this |the |these )?(?:medicines?|medications?|pills?|tablets?)\b",
        question, flags=re.IGNORECASE,
    ):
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


def lookup_words(question):
    if UNSUPPORTED.search(question):
        return set()
    return tokens(question) - {
        "we",
        "discuss",
        "discussed",
        "mention",
        "mentioned",
        "about",
        "last",
        "visit",
        "record",
        "notes",
        "patient",
        "find",
        "say",
        "from",
        "doctor",
        "was",
        "in",
        "it",
        "and",
        "any",
        "does",
        "note",
        "look",
        "up",
    }


def rank_sources(question, excerpts):
    """Return source positions only. The clinic supplies signed text from those positions."""
    words = lookup_words(question)
    if not words:
        return []
    corpus = [tokens(line) for line in excerpts]
    counts = Counter(word for entry in corpus for word in (entry & words))
    weights = {
        word: math.log1p((len(corpus) + 1) / (1 + frequency))
        for word, frequency in counts.items()
    }
    scores = [
        (i, sum(weights[w] for w in entry & words))
        for i, entry in enumerate(corpus)
        if entry & words
    ]
    return [i for i, _ in sorted(scores, key=lambda item: -item[1])[:3]]


def draft_evidence(intake, transcript):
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
    chosen = sorted(ranked[:5])
    if chosen:
        result.append("Transcript excerpts for review:")
        result.extend(
            line if len(line) <= 350 else line[:349] + "…" for _, line, _ in chosen
        )
    return {"summary": "\n".join(result)[:3900], "turns": [i for i, _, _ in chosen]}


def prepare_note(intake, transcript):
    return draft_evidence(intake, transcript)["summary"]
