"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { SINGLE_TTS_VOICE, cleanTextForBrowserSpeech } from "@/lib/tts-constants";

export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult:
    | ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void)
    | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface VoiceOrbProps {
  isThinking: boolean;
  textToSpeak: string | null;
  onTranscript: (text: string) => void;
}

const WAVE_BARS = [0.4, 0.9, 0.6, 1.0, 0.5];

export function VoiceOrb({
  isThinking,
  textToSpeak,
  onTranscript,
}: VoiceOrbProps) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastSpokenRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechSeqRef = useRef<number>(0);

  const stopSpeaking = useCallback(() => {
    speechSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeaking(false);
  }, []);

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      setStatusNote("Voice unavailable in this browser");
    }
    return () => {
      stopSpeaking();
    };
  }, [stopSpeaking]);

  const speakText = useCallback(
    async (rawText: string) => {
      if (typeof window === "undefined") return;
      const clean = cleanTextForBrowserSpeech(rawText);
      if (!clean) return;

      stopSpeaking();
      const seq = speechSeqRef.current;
      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const res = await fetch("/api/voice/synthesize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: clean,
            voice: SINGLE_TTS_VOICE,
            rate: "+0%",
          }),
          signal: controller.signal,
        });
        if (seq !== speechSeqRef.current) return;
        if (!res.ok) {
          stopSpeaking();
          setStatusNote("Voice audio unavailable");
          return;
        }
        const blob = await res.blob();
        if (seq !== speechSeqRef.current) return;
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        audioRef.current = audio;
        audio.onplay = () => {
          if (seq === speechSeqRef.current) setSpeaking(true);
        };
        audio.onended = () => {
          if (seq === speechSeqRef.current) stopSpeaking();
        };
        audio.onerror = () => {
          if (seq === speechSeqRef.current) {
            stopSpeaking();
            setStatusNote("Voice playback failed");
          }
        };
        await audio.play();
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (seq === speechSeqRef.current) {
          stopSpeaking();
          setStatusNote("Voice audio unavailable");
        }
      }
    },
    [stopSpeaking],
  );

  useEffect(() => {
    if (!autoSpeak || !textToSpeak || isThinking) return;
    if (lastSpokenRef.current === textToSpeak) return;
    lastSpokenRef.current = textToSpeak;
    void speakText(textToSpeak);
  }, [autoSpeak, isThinking, speakText, textToSpeak]);

  const toggleListening = () => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      setStatusNote("SpeechRecognition is not supported");
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    stopSpeaking();
    const recognition = new Ctor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
      setStatusNote("Listening…");
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.onerror = (ev) => {
      setListening(false);
      setStatusNote(`Mic error: ${ev.error}`);
    };
    recognition.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setStatusNote(null);
        onTranscript(transcript);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const state: VoiceState = listening
    ? "listening"
    : isThinking
      ? "thinking"
      : speaking
        ? "speaking"
        : "idle";

  const isActive = state !== "idle";

  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-card)]">
      {/* Tactile Mic Pill Button + Live Waveform */}
      <button
        type="button"
        onClick={speaking ? stopSpeaking : toggleListening}
        disabled={!supported && !speaking}
        aria-label={listening ? "Stop listening" : "Activate Voice Genie"}
        className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] disabled:opacity-45 ${
          state === "listening"
            ? "bg-[var(--accent)] text-[#FFFFFF]"
            : state === "speaking"
              ? "bg-[var(--status-veg)] text-[#FFFFFF]"
              : state === "thinking"
                ? "bg-[var(--accent-warm)] text-[#FFFFFF]"
                : "bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-sunken)]"
        }`}
      >
        {listening ? (
          <MicOff className="h-3.5 w-3.5" strokeWidth={1.75} />
        ) : (
          <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
        )}

        {/* Mini waveform bars using transform: scaleY only (Hallmark Floor #2) */}
        <span className="flex h-3.5 items-center gap-[2px]" aria-hidden="true">
          {WAVE_BARS.map((peak, i) => (
            <motion.span
              key={i}
              animate={
                isActive
                  ? { scaleY: [0.35, peak, 0.35] }
                  : { scaleY: 0.35 }
              }
              transition={
                isActive
                  ? {
                      duration: state === "thinking" ? 0.9 : 0.65,
                      repeat: Infinity,
                      delay: i * 0.08,
                      ease: "easeInOut",
                    }
                  : { duration: 0.2 }
              }
              style={{ transformOrigin: "center" }}
              className={`h-full w-[2px] rounded-full ${
                isActive ? "bg-[#FFFFFF]" : "bg-[var(--accent)]"
              }`}
            />
          ))}
        </span>

        <span className="capitalize">
          {statusNote && listening ? "Listening" : state === "idle" ? "Voice" : state}
        </span>
      </button>

      {/* Auto-Speak Toggle */}
      <button
        type="button"
        onClick={() => {
          if (autoSpeak) stopSpeaking();
          setAutoSpeak((v) => !v);
        }}
        aria-label={autoSpeak ? "Mute auto-speak" : "Enable auto-speak"}
        className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors active:scale-[0.95] ${
          autoSpeak
            ? "bg-[var(--status-veg-soft)] text-[var(--status-veg)]"
            : "text-[var(--text-tertiary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        }`}
        title={autoSpeak ? "Auto-speak on" : "Auto-speak off"}
      >
        {autoSpeak ? (
          <Volume2 className="h-3.5 w-3.5" strokeWidth={1.75} />
        ) : (
          <VolumeX className="h-3.5 w-3.5" strokeWidth={1.75} />
        )}
      </button>

      {statusNote && !listening && (
        <span className="pr-2 text-[11px] text-[var(--text-tertiary)]">
          {statusNote}
        </span>
      )}
    </div>
  );
}
