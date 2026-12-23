"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";

export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

export type VoicePersonaId = "friday" | "jarvis" | "desi_genie";

interface VoicePersona {
  id: VoicePersonaId;
  label: string;
  rate: number;
  pitch: number;
  match: (v: SpeechSynthesisVoice) => boolean;
}

const PERSONAS: VoicePersona[] = [
  {
    id: "friday",
    label: "Friday",
    rate: 1.06,
    pitch: 1.08,
    match: (v) =>
      /en-(US|IE|GB)/i.test(v.lang) &&
      /female|samantha|aria|zira|karen/i.test(v.name),
  },
  {
    id: "jarvis",
    label: "Jarvis",
    rate: 0.96,
    pitch: 0.9,
    match: (v) =>
      /en-GB/i.test(v.lang) || /daniel|george|oliver|ryan/i.test(v.name),
  },
  {
    id: "desi_genie",
    label: "Desi Genie",
    rate: 1.0,
    pitch: 1.0,
    match: (v) =>
      /en-IN|hi-IN/i.test(v.lang) ||
      /india|heera|ravi|prabhat|neerja/i.test(v.name),
  },
];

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
  const [personaId, setPersonaId] = useState<VoicePersonaId>("friday");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastSpokenRef = useRef<string | null>(null);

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

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
      };
    }
  }, []);

  const speakText = useCallback(
    (rawText: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        return;
      }
      const clean = rawText
        .replace(/<[^>]+>/g, " ")
        .replace(/[`*_#>-]+/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (!clean) return;

      window.speechSynthesis.cancel();
      const persona = PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
      const utterance = new SpeechSynthesisUtterance(clean.slice(0, 600));
      utterance.rate = persona.rate;
      utterance.pitch = persona.pitch;
      const chosen =
        voices.find(persona.match) ?? voices.find((v) => /en/i.test(v.lang));
      if (chosen) utterance.voice = chosen;

      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [personaId, voices],
  );

  useEffect(() => {
    if (!autoSpeak || !textToSpeak || isThinking) return;
    if (lastSpokenRef.current === textToSpeak) return;
    lastSpokenRef.current = textToSpeak;
    speakText(textToSpeak);
  }, [autoSpeak, isThinking, speakText, textToSpeak]);

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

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
    recognition.lang = personaId === "desi_genie" ? "en-IN" : "en-US";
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

      {/* Compact Persona Switcher */}
      <div
        role="group"
        aria-label="Voice persona"
        className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] p-0.5"
      >
        {PERSONAS.map((p) => {
          const active = personaId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPersonaId(p.id)}
              className={`relative rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="voice-persona-pill"
                  transition={{ type: "spring", stiffness: 450, damping: 34 }}
                  className="absolute inset-0 rounded-full bg-[var(--bg-elevated)] shadow-[var(--shadow-card)]"
                />
              )}
              <span className="relative z-10">{p.label}</span>
            </button>
          );
        })}
      </div>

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
