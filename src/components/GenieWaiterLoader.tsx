"use client";

import { useEffect, useId, useState } from "react";

interface GenieWaiterSvgProps {
  className?: string;
}

/** Custom Genie Waiter SVG (smoky blue tail, white vest, silver cloche — strictly no lamp, no scooter). */
export function GenieWaiterSvg({ className = "w-full h-full" }: GenieWaiterSvgProps) {
  const uid = useId().replace(/:/g, "");
  const bodyId = `${uid}-gwBody`;
  const tailId = `${uid}-gwTail`;
  const clocheId = `${uid}-clocheSilver`;

  return (
    <svg
      viewBox="0 0 180 135"
      className={`${className} overflow-visible drop-shadow-[0_12px_20px_rgba(37,99,235,0.28)]`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={bodyId} x1="10%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="50%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={tailId} x1="100%" y1="20%" x2="0%" y2="80%">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="60%" stopColor="#60A5FA" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={clocheId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="45%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      {/* Trailing Wind / Speed Lines */}
      <g stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" opacity="0.8">
        <line x1="8" y1="62" x2="30" y2="62" className="speed-line-1" />
        <line x1="0" y1="78" x2="26" y2="78" className="speed-line-2" />
        <line x1="12" y1="94" x2="34" y2="94" className="speed-line-3" />
      </g>

      {/* Trailing Magic Blue Sparkles */}
      <g fill="#3B82F6">
        <path
          d="M22 42 L24 47 L29 49 L24 51 L22 56 L20 51 L15 49 L20 47 Z"
          className="sparkle-1"
        />
        <path
          d="M12 68 L13.5 72 L17.5 73.5 L13.5 75 L12 79 L10.5 75 L6.5 73.5 L10.5 72 Z"
          className="sparkle-2"
          fill="#60A5FA"
        />
        <circle cx="32" cy="100" r="3" className="sparkle-3" fill="#60A5FA" />
      </g>

      {/* Smoky Blue Floating Tail (NO LAMP!) */}
      <path
        d="M68 84 C52 94, 34 96, 18 108 C32 108, 48 112, 66 99 C76 92, 82 88, 86 82 Z"
        fill={`url(#${tailId})`}
      />

      {/* Genie Torso leaning forward in motion */}
      <g transform="rotate(9 82 65)">
        <path
          d="M62 52 C58 68, 66 84, 78 86 L98 86 C106 84, 110 68, 102 52 C92 44, 72 44, 62 52 Z"
          fill={`url(#${bodyId})`}
        />

        {/* Sleek Waiter White Vest & Lapels */}
        <path d="M74 51 L94 51 L92 84 L74 84 Z" fill="#FFFFFF" />
        <path
          d="M74 51 L84 68 L94 51"
          fill="#F1F5F9"
          stroke="#CBD5E1"
          strokeWidth="1"
        />
        <circle cx="84" cy="74" r="1.4" fill="#1C1917" />
        <circle cx="84" cy="80" r="1.4" fill="#1C1917" />

        {/* Crisp Waiter Bow Tie */}
        <path d="M78 52 L84 55 L78 58 Z" fill="#1E293B" />
        <path d="M90 52 L84 55 L90 58 Z" fill="#1E293B" />
        <circle cx="84" cy="55" r="1.8" fill="#EA580C" />

        {/* Gold Sash */}
        <path
          d="M67 81 Q82 87 99 81"
          stroke="#FACC15"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />

        {/* Back Arm tucked neatly */}
        <path
          d="M65 55 C54 62, 54 74, 68 74"
          stroke="#60A5FA"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
        />

        {/* Friendly Head */}
        <circle cx="86" cy="34" r="16" fill="#60A5FA" />
        <circle cx="86" cy="34" r="14.5" fill={`url(#${bodyId})`} />

        {/* Topknot */}
        <path
          d="M82 19 C78 10, 92 7, 96 15 C91 17, 88 18, 86 21 Z"
          fill="#1D4ED8"
        />
        <ellipse cx="85" cy="19" rx="4.5" ry="2" fill="#FACC15" />

        {/* Happy Eyes & Smile */}
        <ellipse cx="84" cy="33" rx="2.1" ry="2.8" fill="#0F172A" />
        <ellipse cx="94" cy="33" rx="2.1" ry="2.8" fill="#0F172A" />
        <circle cx="84.7" cy="31.8" r="0.9" fill="#FFFFFF" />
        <circle cx="94.7" cy="31.8" r="0.9" fill="#FFFFFF" />
        <path
          d="M84 40 Q90 45 96 40"
          stroke="#0F172A"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* Extended Front Arm Holding Serving Tray */}
      <path
        d="M98 58 L128 62"
        stroke="#60A5FA"
        strokeWidth="8.5"
        strokeLinecap="round"
      />
      <rect
        x="120"
        y="57"
        width="6"
        height="10"
        rx="2"
        fill="#FACC15"
        transform="rotate(8 123 62)"
      />

      {/* Gleaming Covered Silver Cloche Tray */}
      <g transform="translate(106, 26)">
        <path
          d="M8 31 A22 22 0 0 1 52 31 Z"
          fill={`url(#${clocheId})`}
          stroke="#94A3B8"
          strokeWidth="1"
        />
        <path
          d="M16 26 A16 16 0 0 1 30 13"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
          opacity="0.9"
        />
        <circle cx="30" cy="7" r="3.5" fill="#94A3B8" />
        <circle cx="29" cy="6" r="1.2" fill="#FFFFFF" />
        <rect x="0" y="30" width="60" height="5" rx="2.5" fill="#475569" />
        <rect x="2" y="30" width="56" height="2" rx="1" fill="#CBD5E1" />
      </g>
    </svg>
  );
}

interface GenieWaiterSplashProps {
  city?: string;
  onDone: () => void;
}

/** Full-screen initial app-load splash featuring ONLY the Genie Waiter gliding 0% -> 100%. */
export function GenieWaiterSplash({ city, onDone }: GenieWaiterSplashProps) {
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const duration = 2200;
    const startTime = performance.now();
    let rafId = 0;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let removeTimer: ReturnType<typeof setTimeout> | null = null;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const raw = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - raw, 2.2);
      setProgress(Math.round(eased * 100));

      if (raw < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        hideTimer = setTimeout(() => {
          setFadingOut(true);
          removeTimer = setTimeout(onDone, 360);
        }, 280);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (hideTimer) clearTimeout(hideTimer);
      if (removeTimer) clearTimeout(removeTimer);
    };
  }, [onDone]);

  const actorLeft = 10 + (progress / 100) * 80;

  return (
    <div
      role="status"
      aria-label="Loading Twiggy Genie"
      className={`fixed inset-0 z-[100] flex select-none flex-col items-center justify-center bg-[#FAF8F5] px-5 transition-opacity duration-300 ${
        fadingOut ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* Top Brand + Skip */}
      <div className="mb-10 flex w-full max-w-[640px] items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/twiggy-genie-logo.jpg"
            alt="Twiggy Genie"
            className="h-9 w-9 rounded-xl border border-[var(--border-hairline)] bg-white object-contain p-0.5 shadow-sm"
          />
          <span className="font-serif text-lg font-bold tracking-tight text-[#1C1917]">
            Twiggy Genie
          </span>
          {city && (
            <span className="hidden text-xs font-medium text-[#78716C] sm:inline">
              • {city}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setFadingOut(true);
            setTimeout(onDone, 220);
          }}
          className="rounded-full border border-[var(--border-hairline)] bg-white px-3.5 py-1.5 text-xs font-bold text-[#57534E] transition hover:border-[#1C1917] hover:text-[#1C1917]"
        >
          Skip →
        </button>
      </div>

      {/* Horizontal Animated Track */}
      <div className="relative w-full max-w-[640px]">
        <div className="relative h-[135px] w-full overflow-hidden">
          <div
            className="absolute bottom-2 -translate-x-1/2 will-change-transform"
            style={{ left: `${actorLeft}%` }}
          >
            <div className="waiter-bob flex h-[126px] w-[160px] items-center justify-center">
              <GenieWaiterSvg />
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-[#E7E5E4]">
          <div
            className="h-full rounded-full bg-[#EA580C]"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Status Row */}
        <div className="mt-4 flex items-center justify-between text-xs font-bold">
          <span className="text-[#57534E]">
            {progress >= 100
              ? "Your table is ready!"
              : "Genie Waiter is gliding your menu in…"}
          </span>
          <span className="font-mono text-sm tabular-nums text-[#EA580C]">
            {progress}%
          </span>
        </div>
      </div>
    </div>
  );
}

interface GenieWaiterInlineProps {
  label?: string;
}

/** Compact Genie Waiter loader for section / drawer / page loading states. */
export function GenieWaiterInline({
  label = "Genie Waiter is preparing your view…",
}: GenieWaiterInlineProps) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[#FFFFFF] px-6 py-12 text-center shadow-[var(--shadow-card)]"
    >
      <div className="waiter-bob h-[108px] w-[140px]">
        <GenieWaiterSvg />
      </div>
      <div className="mt-3 h-[3px] w-48 overflow-hidden rounded-full bg-[#E7E5E4]">
        <div className="h-full w-2/3 animate-pulse rounded-full bg-[#EA580C]" />
      </div>
      <p className="mt-3 text-xs font-bold text-[#57534E]">{label}</p>
    </div>
  );
}
