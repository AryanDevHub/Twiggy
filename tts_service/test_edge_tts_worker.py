import asyncio
import unittest
from unittest.mock import patch

from tts_service.edge_tts_worker import (
    ALLOWED_VOICES,
    DEFAULT_VOICE,
    MAX_TEXT_LENGTH,
    normalize_rate,
    prepare_tts_text,
    synthesize_mp3_bytes,
    validate_voice,
)


class _FakeCommunicateSuccess:
    def __init__(self, text: str, voice: str, rate: str):
        self.text = text
        self.voice = voice
        self.rate = rate

    async def stream(self):
        yield {"type": "audio", "data": b"ID3\x03\x00"}
        yield {"type": "audio", "data": b"\xff\xfb\x90\x00fake-mp3-frame"}


class _FakeCommunicateFailure:
    def __init__(self, text: str, voice: str, rate: str):
        pass

    async def stream(self):
        raise ConnectionError("Simulated upstream Edge TTS failure")
        yield  # pragma: no cover


class EdgeTtsWorkerTests(unittest.TestCase):
    def test_valid_and_default_voices(self):
        self.assertEqual(validate_voice(None), DEFAULT_VOICE)
        self.assertEqual(DEFAULT_VOICE, "en-IN-PrabhatNeural")
        self.assertEqual(ALLOWED_VOICES, frozenset({"en-IN-PrabhatNeural"}))
        self.assertEqual(validate_voice("en-IN-PrabhatNeural"), "en-IN-PrabhatNeural")

    def test_invalid_voice_rejected(self):
        for bad_voice in ("en-IN-NeerjaNeural", "hi-IN-SwaraNeural", "en-US-FakeVoice"):
            with self.assertRaises(ValueError):
                validate_voice(bad_voice)

    def test_empty_and_long_text_rejected(self):
        with self.assertRaises(ValueError):
            prepare_tts_text("   \n\t ")
        with self.assertRaises(ValueError):
            prepare_tts_text("a" * (MAX_TEXT_LENGTH + 1))
        self.assertEqual(prepare_tts_text("  Hello   world  "), "Hello world")

    def test_rate_normalization(self):
        self.assertEqual(normalize_rate(None), "+0%")
        self.assertEqual(normalize_rate(1.0), "+0%")
        self.assertEqual(normalize_rate(1.25), "+25%")
        self.assertEqual(normalize_rate(0.85), "-15%")
        self.assertEqual(normalize_rate("+15%"), "+15%")
        with self.assertRaises(ValueError):
            normalize_rate(3.0)
        with self.assertRaises(ValueError):
            normalize_rate("fast")

    def test_synthesize_mp3_bytes_in_memory(self):
        with patch("tts_service.edge_tts_worker.edge_tts.Communicate", _FakeCommunicateSuccess):
            audio = asyncio.run(
                synthesize_mp3_bytes(
                    text="Your Kadai Paneer order is ready.",
                    voice="en-IN-PrabhatNeural",
                    rate=1.0,
                )
            )
        self.assertTrue(audio.startswith(b"ID3"))
        self.assertGreater(len(audio), 10)

    def test_external_service_failure_raises(self):
        with patch("tts_service.edge_tts_worker.edge_tts.Communicate", _FakeCommunicateFailure):
            with self.assertRaises(ConnectionError):
                asyncio.run(
                    synthesize_mp3_bytes(
                        text="Testing upstream error",
                        voice="en-IN-PrabhatNeural",
                    )
                )


if __name__ == "__main__":
    unittest.main()
