"""Export comparable offline measurements to the frontend, diagnostics to stderr."""
import json
import sys
from contextlib import redirect_stdout

from assistant import rank_sources
from evaluate import CASES, evaluate
from evaluate_workflows import report
from retrieval import LocalSearch


def measure(label, rank):
    with redirect_stdout(sys.stderr):
        groups = report(rank)
        groups["original"] = [evaluate(rank), len(CASES)]
    return {"label": label, "groups": groups}


if __name__ == "__main__":
    search = LocalSearch()
    print(json.dumps([
        measure("Keywords", rank_sources),
        measure("MiniLM + keywords", lambda q, docs: search.rank(q, docs, vocabulary=False)),
        measure("With clinic vocabulary", search.rank),
    ], indent=2))
