"""Reusable asynchronous Edge TTS synthesis worker for Twiggy Genie.

Converts validated assistant text into MP3 audio bytes in memory using edge-tts
without writing temporary audio files to disk.
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import os
import re
import ssl
import sys
from typing import Iterable

import certifi
import edge_tts
import edge_tts.communicate
import edge_tts.voices

DEFAULT_VOICE = "en-IN-PrabhatNeural"
ALLOWED_VOICES = frozenset({"en-IN-PrabhatNeural"})
MAX_TEXT_LENGTH = 1500
RATE_PATTERN = re.compile(r"^[+-](?:[0-4]?\d|50)%$")


def build_ssl_context() -> ssl.SSLContext:
    """Create a verified SSL context honoring certifi and optional proxy CA bundles."""
    ctx = ssl.create_default_context(cafile=certifi.where())
    for env_key in ("SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE"):
        ca_path = os.environ.get(env_key)
        if ca_path and os.path.exists(ca_path):
            ctx.load_verify_locations(cafile=ca_path)
            break
    return ctx


def configure_edge_tts_ssl() -> ssl.SSLContext:
    ctx = build_ssl_context()
    edge_tts.voices.SSL_CTX = ctx
    edge_tts.communicate.SSL_CTX = ctx
    return ctx


def validate_voice(voice: str | None) -> str:
    candidate = (voice or DEFAULT_VOICE).strip()
    if candidate not in ALLOWED_VOICES:
        raise ValueError(
            f"Unsupported voice '{candidate}'. Allowed voices: {', '.join(sorted(ALLOWED_VOICES))}."
        )
    return candidate


def normalize_rate(rate: str | float | int | None) -> str:
    if rate is None:
        return "+0%"
    if isinstance(rate, (int, float)) and not isinstance(rate, bool):
        if rate < 0.75 or rate > 1.5:
            raise ValueError("Numeric rate multiplier must be between 0.75 and 1.5.")
        pct = round((float(rate) - 1.0) * 100)
        return f"+{pct}%" if pct >= 0 else f"{pct}%"
    if isinstance(rate, str):
        trimmed = rate.strip()
        if RATE_PATTERN.match(trimmed):
            return trimmed
        try:
            numeric = float(trimmed)
        except ValueError as exc:
            raise ValueError("Invalid speaking rate format.") from exc
        return normalize_rate(numeric)
    raise ValueError("Invalid speaking rate type.")


def prepare_tts_text(text: str) -> str:
    if not isinstance(text, str):
        raise ValueError("Text must be a string.")
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        raise ValueError("Text must not be empty.")
    if len(cleaned) > MAX_TEXT_LENGTH:
        raise ValueError(f"Text exceeds maximum length of {MAX_TEXT_LENGTH} characters.")
    return cleaned


async def stream_mp3_chunks(
    text: str,
    voice: str = DEFAULT_VOICE,
    rate: str | float | int | None = "+0%",
) -> Iterable[bytes]:
    """Yield MP3 audio chunks asynchronously from edge-tts."""
    configure_edge_tts_ssl()
    validated_voice = validate_voice(voice)
    validated_rate = normalize_rate(rate)
    cleaned_text = prepare_tts_text(text)

    communicate = edge_tts.Communicate(
        text=cleaned_text,
        voice=validated_voice,
        rate=validated_rate,
    )
    chunks: list[bytes] = []
    async for event in communicate.stream():
        if event.get("type") == "audio":
            data = event.get("data")
            if data:
                chunks.append(data)
    if not chunks:
        raise RuntimeError("No audio chunks returned by speech service.")
    return chunks


async def synthesize_mp3_bytes(
    text: str,
    voice: str = DEFAULT_VOICE,
    rate: str | float | int | None = "+0%",
) -> bytes:
    """Synthesize MP3 audio bytes in memory without temporary files."""
    configure_edge_tts_ssl()
    validated_voice = validate_voice(voice)
    validated_rate = normalize_rate(rate)
    cleaned_text = prepare_tts_text(text)

    communicate = edge_tts.Communicate(
        text=cleaned_text,
        voice=validated_voice,
        rate=validated_rate,
    )
    buffer = io.BytesIO()
    async for event in communicate.stream():
        if event.get("type") == "audio":
            data = event.get("data")
            if data:
                buffer.write(data)

    audio_bytes = buffer.getvalue()
    if not audio_bytes:
        raise RuntimeError("Speech synthesis produced empty audio.")
    return audio_bytes


async def list_verified_indian_voices() -> list[dict[str, str]]:
    """List verified en-IN and hi-IN voices from edge-tts."""
    configure_edge_tts_ssl()
    voices = await edge_tts.list_voices()
    return [
        {
            "shortName": v["ShortName"],
            "gender": v["Gender"],
            "locale": v["Locale"],
        }
        for v in voices
        if v.get("Locale") in ("en-IN", "hi-IN")
    ]


async def _serve_loop() -> int:
    """Persistent line-delimited JSON server mode to avoid Python cold-start per request."""
    configure_edge_tts_ssl()
    while True:
        line = await asyncio.to_thread(sys.stdin.readline)
        if not line:
            break
        trimmed = line.strip()
        if not trimmed:
            continue
        req_id = None
        try:
            payload = json.loads(trimmed)
            req_id = payload.get("id")
            text = payload.get("text", "")
            voice = payload.get("voice", DEFAULT_VOICE)
            rate = payload.get("rate", "+0%")
            mp3_bytes = await synthesize_mp3_bytes(text=text, voice=voice, rate=rate)
            response = {
                "id": req_id,
                "ok": True,
                "audioBase64": base64.b64encode(mp3_bytes).decode("ascii"),
            }
        except ValueError as exc:
            response = {
                "id": req_id,
                "ok": False,
                "code": "INVALID_INPUT",
                "message": str(exc),
            }
        except Exception as exc:
            response = {
                "id": req_id,
                "ok": False,
                "code": "SYNTHESIS_FAILED",
                "message": type(exc).__name__,
            }
        sys.stdout.write(json.dumps(response) + "\n")
        sys.stdout.flush()
    return 0


def _main() -> int:
    if "--server" in sys.argv[1:]:
        return asyncio.run(_serve_loop())
    try:
        raw_input = sys.stdin.buffer.read().decode("utf-8")
        payload = json.loads(raw_input) if raw_input.strip() else {}
        text = payload.get("text", "")
        voice = payload.get("voice", DEFAULT_VOICE)
        rate = payload.get("rate", "+0%")
        mp3_bytes = asyncio.run(synthesize_mp3_bytes(text=text, voice=voice, rate=rate))
        sys.stdout.buffer.write(mp3_bytes)
        sys.stdout.buffer.flush()
        return 0
    except ValueError as exc:
        sys.stderr.write(json.dumps({"code": "INVALID_INPUT", "message": str(exc)}))
        return 2
    except Exception as exc:
        sys.stderr.write(json.dumps({"code": "SYNTHESIS_FAILED", "message": type(exc).__name__}))
        return 1


if __name__ == "__main__":
    raise SystemExit(_main())
