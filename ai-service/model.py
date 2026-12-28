"""Download the small English speech model during the image build only."""

import hashlib
import urllib.request
import zipfile
from pathlib import Path

MODEL = "vosk-model-small-en-us-0.15"
SHA256 = "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"

if __name__ == "__main__":
    archive = Path("speech.zip")
    urllib.request.urlretrieve(
        "https://alphacephei.com/vosk/models/" + MODEL + ".zip", archive
    )
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected speech model archive")
    with zipfile.ZipFile(archive) as bundle:
        bundle.extractall()
    archive.unlink()
