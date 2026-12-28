import json
from typing import Literal

from assistant import choose, draft_evidence, rank_sources
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from model import MODEL
from pydantic import BaseModel, Field
from vosk import KaldiRecognizer, Model, SetLogLevel

SetLogLevel(-1)
speech = Model(MODEL)
api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Question(BaseModel):
    role: Literal["patient", "doctor", "admin"]
    question: str = Field(max_length=500)


class Notes(BaseModel):
    intake: str = Field(max_length=1200)
    transcript: list[str] = Field(max_length=300)


class History(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    excerpts: list[str] = Field(max_length=40)


@api.get("/health")
def health():
    return {"status": "ok", "speech": MODEL, "retrieval": "local"}


@api.post("/choose")
def intent(req: Question):
    return {"topic": choose(req.role, req.question)}


@api.post("/draft")
def draft(req: Notes):
    return draft_evidence(req.intake, req.transcript)


@api.post("/history")
def history(req: History):
    return {"positions": rank_sources(req.question, req.excerpts)}


def decode(samples):
    recognizer = KaldiRecognizer(speech, 16000)
    recognizer.AcceptWaveform(samples)
    return json.loads(recognizer.FinalResult())["text"]


@api.post("/speech")
async def transcribe(req: Request):
    samples = await req.body()
    if not samples or len(samples) > 512000 or len(samples) % 2:
        raise HTTPException(status_code=400, detail="Expected PCM16 mono at 16 kHz")
    return {"text": await run_in_threadpool(decode, samples)}
