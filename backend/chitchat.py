"""ChitChat back end: Whisper (transcription) + Chatterbox Turbo (voice-cloned TTS) on Modal.

Deployed automatically by .github/workflows/deploy-backend.yml.
Endpoints (all need the X-App-Key header when APP_KEY is set):
  GET  /health      -> {"ok": true}   (also wakes the GPU up)
  POST /transcribe  -> form: audio=<file>                      returns {"text", "language"}
  POST /generate    -> form: text, voice=<file>, speed=1.0      returns audio/mpeg
"""
import os
import re
import subprocess
import tempfile
import threading

import modal

app = modal.App("chitchat")

models = modal.Volume.from_name("chitchat-models", create_if_missing=True)
secrets = modal.Secret.from_name("chitchat-secrets")  # created by the GitHub workflow

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "git")
    .pip_install(
        "chatterbox-tts",
        "openai-whisper",
        "soundfile",
        "fastapi[standard]",
        "python-multipart",
    )
    .env({"HF_HOME": "/models/hf"})
)

# ---------------------------------------------------------------- settings
GPU = "T4"                 # cheapest GPU; "L4" is faster
WHISPER_MODEL = "turbo"    # good accuracy, fast
LANGUAGE = "en"            # transcribe as English (skips auto-detection); None = auto-detect
REF_SECONDS = 15           # how much of your voice recording is used
LINE_GAP = 0.35            # silence between lines (seconds)
PARAGRAPH_GAP = 0.7        # silence at a blank line
SENTENCE_GAP = 0.12        # silence between generated chunks
DEFAULT_PAUSE = 0.8        # [pause] with no number
CHUNK_CHARS = 250          # max characters sent to the model at once

PAUSE_RE = re.compile(r"\[pause(?:\s+(\d+(?:\.\d+)?)\s*s?)?\]", re.IGNORECASE)


def _clean_env():
    # The workflow stores HF_TOKEN="none" when you didn't add one; hide it from huggingface_hub.
    if os.environ.get("HF_TOKEN", "").strip().lower() in ("", "none"):
        os.environ.pop("HF_TOKEN", None)


def _ffmpeg_to_wav(src_bytes: bytes, dst: str, seconds=None):
    with tempfile.NamedTemporaryFile(delete=False) as f:
        f.write(src_bytes)
        src = f.name
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1"]
    if seconds:
        cmd += ["-t", str(seconds)]
    cmd.append(dst)
    try:
        subprocess.run(cmd, check=True)
    finally:
        os.unlink(src)


def _chunks(text: str):
    """Split one line into sentence groups of at most CHUNK_CHARS."""
    text = " ".join(text.split())
    if not text:
        return []
    sentences = re.split(r"(?<=[.!?…])\s+", text)
    out, cur = [], ""
    for s in sentences:
        if cur and len(cur) + 1 + len(s) > CHUNK_CHARS:
            out.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        out.append(cur)
    return out


def parse_script(text: str):
    """Turn the edited script into [("speech", str) | ("silence", seconds), ...]."""
    items = []
    paragraphs = [p for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    for pi, para in enumerate(paragraphs):
        if pi:
            items.append(("silence", PARAGRAPH_GAP))
        lines = [l for l in para.split("\n") if l.strip()]
        for li, line in enumerate(lines):
            if li:
                items.append(("silence", LINE_GAP))
            pos = 0
            for m in PAUSE_RE.finditer(line):
                items += [("speech", c) for c in _chunks(line[pos:m.start()])]
                items.append(("silence", float(m.group(1) or DEFAULT_PAUSE)))
                pos = m.end()
            items += [("speech", c) for c in _chunks(line[pos:])]
    return items


@app.function(image=image, volumes={"/models": models}, secrets=[secrets], timeout=1800)
def download_models():
    """Run once after deploy so the first real request doesn't have to download weights."""
    _clean_env()
    import whisper

    whisper.load_model(WHISPER_MODEL, device="cpu", download_root="/models/whisper")
    try:
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        ChatterboxTurboTTS.from_pretrained(device="cpu")
    except Exception as e:  # weights are cached before loading, so this is usually harmless
        print("Chatterbox load on CPU raised (weights may still be cached):", repr(e))
    models.commit()
    print("Models cached.")


@app.cls(
    image=image,
    gpu=GPU,
    volumes={"/models": models},
    secrets=[secrets],
    scaledown_window=300,   # stay warm 5 min after the last request
    timeout=1200,
    max_containers=1,       # never run more than one GPU at a time
)
class ChitChat:
    @modal.enter()
    def load(self):
        _clean_env()
        import whisper
        from chatterbox.tts_turbo import ChatterboxTurboTTS

        self.lock = threading.Lock()
        self.whisper = whisper.load_model(WHISPER_MODEL, device="cuda", download_root="/models/whisper")
        self.tts = ChatterboxTurboTTS.from_pretrained(device="cuda")

    def _transcribe(self, data: bytes, filename: str):
        suffix = os.path.splitext(filename or "")[1] or ".mp3"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
            f.write(data)
            path = f.name
        try:
            with self.lock:
                result = self.whisper.transcribe(path, fp16=True, language=LANGUAGE)
        finally:
            os.unlink(path)
        # Join Whisper's fragments; start a new paragraph after a gap of > 1.2 s.
        paras, cur, last_end = [], "", None
        for s in result.get("segments", []):
            if last_end is not None and s["start"] - last_end > 1.2 and cur:
                paras.append(cur.strip())
                cur = ""
            cur += " " + s["text"].strip()
            last_end = s["end"]
        if cur.strip():
            paras.append(cur.strip())
        return {"text": "\n\n".join(paras), "language": result.get("language")}

    def _generate(self, text: str, voice: bytes, speed: float) -> bytes:
        import soundfile as sf
        import torch

        items = parse_script(text)
        if not any(k == "speech" for k, _ in items):
            raise ValueError("The script has no text to read.")
        workdir = tempfile.mkdtemp()
        ref = os.path.join(workdir, "ref.wav")
        _ffmpeg_to_wav(voice, ref, seconds=REF_SECONDS)

        sr = self.tts.sr
        parts = []
        with self.lock:
            for kind, val in items:
                if kind == "silence":
                    parts.append(torch.zeros(1, int(sr * val)))
                    continue
                w = self.tts.generate(val, audio_prompt_path=ref).detach().cpu().float()
                if w.dim() == 1:
                    w = w.unsqueeze(0)
                parts.append(w)
                parts.append(torch.zeros(1, int(sr * SENTENCE_GAP)))
        audio = torch.cat(parts, dim=1).squeeze(0).numpy()

        wav_path = os.path.join(workdir, "out.wav")
        mp3_path = os.path.join(workdir, "out.mp3")
        sf.write(wav_path, audio, sr)
        speed = min(max(speed, 0.5), 2.0)
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path]
        if abs(speed - 1.0) > 0.01:
            cmd += ["-filter:a", f"atempo={speed}"]
        cmd += ["-ac", "1", "-b:a", "128k", mp3_path]
        subprocess.run(cmd, check=True)
        with open(mp3_path, "rb") as f:
            return f.read()

    @modal.asgi_app()
    def web(self):
        from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
        from fastapi.middleware.cors import CORSMiddleware
        from fastapi.responses import Response

        api = FastAPI(title="ChitChat")
        api.add_middleware(
            CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
        )
        app_key = os.environ.get("APP_KEY", "")

        def check(key: str):
            if app_key and key != app_key:
                raise HTTPException(status_code=401, detail="Wrong access key")

        @api.get("/health")
        def health(x_app_key: str = Header(default="")):
            check(x_app_key)
            return {"ok": True}

        @api.post("/transcribe")
        def transcribe(audio: UploadFile = File(...), x_app_key: str = Header(default="")):
            check(x_app_key)
            return self._transcribe(audio.file.read(), audio.filename)

        @api.post("/generate")
        def generate(
            text: str = Form(...),
            voice: UploadFile = File(...),
            speed: float = Form(1.0),
            x_app_key: str = Header(default=""),
        ):
            check(x_app_key)
            try:
                mp3 = self._generate(text, voice.file.read(), speed)
            except ValueError as e:
                raise HTTPException(status_code=400, detail=str(e))
            return Response(content=mp3, media_type="audio/mpeg")

        return api
