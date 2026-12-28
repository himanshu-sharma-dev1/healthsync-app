import json
from typing import Literal

from assistant import choose, prepare_note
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


@api.get("/health")
def health():
    return {"status": "ok", "speech": MODEL, "retrieval": "local"}


@api.post("/choose")
def intent(req: Question):
    return {"topic": choose(req.role, req.question)}


@api.post("/draft")
def draft(req: Notes):
    return {"summary": prepare_note(req.intake, req.transcript)}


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
