"""Small on-device encoder for matching questions to authorized signed excerpts."""
import hashlib
import os
import threading
import urllib.request
from pathlib import Path

REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
BASE = f"https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/{REVISION}/"
GRAPH = "onnx/model_quint8_avx2.onnx"
FILES = {
    GRAPH: "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
    "tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
}
DIRECTORY = Path(os.getenv("LOCAL_ENCODER", "encoder"))


def install():
    """Download only at image build time. Never fetch weights during a visit."""
    DIRECTORY.mkdir(exist_ok=True)
    for filename, digest in FILES.items():
        path = DIRECTORY / Path(filename).name
        with urllib.request.urlopen(BASE + filename, timeout=90) as response:
            data = response.read(25_000_000)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("Unexpected local search model file")
        path.write_bytes(data)


class LocalSearch:
    def __init__(self):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(DIRECTORY / Path(GRAPH).name), opts, providers=["CPUExecutionProvider"]
        )
        self.tokenizer = Tokenizer.from_file(str(DIRECTORY / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=256)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        self.gate = threading.Lock()

    def _embed(self, lines):
        import numpy as np

        encoded = self.tokenizer.encode_batch(lines)
        inputs = {
            field: np.asarray([getattr(row, prop) for row in encoded], dtype=np.int64)
            for field, prop in (
                ("input_ids", "ids"),
                ("attention_mask", "attention_mask"),
                ("token_type_ids", "type_ids"),
            )
        }
        states = self.session.run(None, inputs)[0]
        # Mean pooling ignoring padding, followed by L2 normalization.
        mask = inputs["attention_mask"][..., None].astype(np.float32)
        pooled = (states * mask).sum(axis=1) / mask.sum(axis=1).clip(min=1)
        return pooled / np.linalg.norm(pooled, axis=1, keepdims=True).clip(min=1e-9)

    def rank(self, question, excerpts, *, vocabulary=True):
        from assistant import lookup_words, rank_sources, tokens

        words = lookup_words(question)
        if not words or not excerpts:
            return []
        # The encoder sees at most 40 passages from this request. Never index
        # or cache a patient's text beyond the request.
        with self.gate:
            query = self._embed([question])[0]
            scores = []
            for start in range(0, len(excerpts), 8):
                vectors = self._embed(excerpts[start : start + 8])
                scores.extend((vectors @ query).tolist())
        # Keep literal matches even in a long document beyond the token limit.
        literal = rank_sources(question, excerpts)
        from concepts import concepts
        requested = concepts(question) if vocabulary else set()
        ranked = []
        for i, score in enumerate(scores):
            overlap = requested & concepts(excerpts[i]) if requested else set()
            if i in literal or score >= 0.40 or (overlap and overlap == requested):
                coverage = len(words & tokens(excerpts[i])) / len(words)
                ranked.append((i, score + 0.18 * coverage + 0.32 * len(overlap)))
        return [i for i, _ in sorted(ranked, key=lambda item: -item[1])[:3]]


if __name__ == "__main__":
    install()
