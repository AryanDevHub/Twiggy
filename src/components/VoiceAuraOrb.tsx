"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";

export type AuraMode = "idle" | "listening" | "thinking" | "speaking";

interface VoiceAuraOrbProps {
  mode: AuraMode;
  onClick: () => void;
  disabled?: boolean;
}

const CENTER_BARS = [0.28, 0.55, 0.9, 0.48, 1.0, 0.62, 0.85, 0.42, 0.28];

/**
 * Warm cream & saffron-gold concentric waveform orb matching the reference
 * Voice Chat screen — reacts to real Web Audio mic amplitude when listening,
 * pulses during thinking/speaking, with zero blue/purple colors.
 */
export function VoiceAuraOrb({
  mode,
  onClick,
  disabled = false,
}: VoiceAuraOrbProps) {
  const [volume, setVolume] = useState(0);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (mode !== "listening") {
      setVolume(0);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      return;
    }

    let cancelled = false;
    async function startMicMeter() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtor();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const loop = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 255;
          setVolume(Math.min(1, avg * 2.4));
          rafRef.current = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        // Gracefully fall back to CSS animation
      }
    }

    void startMicMeter();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [mode]);

  const active = mode !== "idle";
  const ringScale = mode === "listening" ? 1 + volume * 0.16 : 1;

  return (
    <div className="relative flex w-full items-center justify-center py-4">
      {/* Subtle horizontal waveform hairline behind orb */}
      <svg
        viewBox="0 0 360 80"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-16 w-full -translate-y-1/2 opacity-65"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M0 40 H38 L44 28 L50 52 L56 22 L62 56 L68 32 L74 46 L80 40 H280 L286 30 L292 50 L298 20 L304 58 L310 34 L316 48 L322 40 H360"
          stroke="#F59E0B"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={mode === "listening" ? "Stop listening" : "Start voice command"}
        className="group relative flex h-[150px] w-[150px] shrink-0 items-center justify-center rounded-full border-0 bg-transparent outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EA580C]/50 disabled:opacity-50"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        {/* Warm golden concentric halo rings */}
        <motion.span
          aria-hidden="true"
          animate={
            active
              ? { scale: [1, 1.24 + volume * 0.18, 1], opacity: [0.55, 0.15, 0.55] }
              : { scale: [1, 1.08, 1], opacity: [0.42, 0.22, 0.42] }
          }
          transition={{ duration: mode === "thinking" ? 1.1 : 2.6, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute -inset-3 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(245,158,11,0.34) 0%, rgba(234,88,12,0.16) 52%, rgba(250,248,245,0) 74%)",
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 rounded-full border border-[#F59E0B]/30"
        />

        {/* Core cream orb with amber border & center vertical waveform */}
        <motion.span
          animate={{ scale: ringScale }}
          transition={{ type: "spring", stiffness: 280, damping: 22 }}
          className="relative flex h-[126px] w-[126px] items-center justify-center rounded-full border-2 border-[#F59E0B] bg-[#FFFDF9] shadow-[0_10px_30px_-8px_rgba(234,88,12,0.28)]"
        >
          {/* Small sparkle diamond top-right inside circle (matches reference) */}
          <span
            aria-hidden="true"
            className="absolute right-6 top-5 h-3 w-3 rotate-45 rounded-[2px] bg-[#F59E0B]"
          />

          {/* Center waveform bars */}
          <span className="flex h-12 items-center gap-[4px]" aria-hidden="true">
            {CENTER_BARS.map((peak, i) => (
              <motion.span
                key={i}
                animate={
                  active
                    ? { scaleY: [0.3, Math.min(1, peak + volume * 0.35), 0.3] }
                    : { scaleY: peak * 0.72 }
                }
                transition={
                  active
                    ? {
                        duration: mode === "thinking" ? 0.65 : 0.85,
                        repeat: Infinity,
                        delay: i * 0.06,
                        ease: "easeInOut",
                      }
                    : { duration: 0.25 }
                }
                style={{ transformOrigin: "center" }}
                className="h-full w-[3px] rounded-full bg-gradient-to-b from-[#F59E0B] to-[#EA580C]"
              />
            ))}
          </span>
        </motion.span>
      </button>
    </div>
  );
}
