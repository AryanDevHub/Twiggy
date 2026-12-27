"use client";

import { useEffect, useId, useRef, useState } from "react";

interface GenieWaiterSvgProps {
  className?: string;
}

/** Studio-Quality Floating Blue Genie Waiter SVG carrying a silver cloche platter (strictly no lamp). */
export function GenieWaiterSvg({
  className = "w-full h-full",
}: GenieWaiterSvgProps) {
  const uid = useId().replace(/:/g, "");
  const skinId = `${uid}-genieSkin`;
  const faceId = `${uid}-genieFace`;
  const tailId = `${uid}-magicTail`;
  const vestId = `${uid}-waiterVest`;
  const clocheId = `${uid}-clocheSilver`;
  const trayId = `${uid}-trayEdge`;

  return (
    <svg
      viewBox="0 0 180 140"
      className={`${className} overflow-visible`}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Floating blue genie waiter carrying a silver cloche platter"
    >
      <defs>
        <linearGradient id={skinId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="45%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={faceId} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#BAE6FD" />
          <stop offset="50%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={tailId} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="55%" stopColor="#60A5FA" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={vestId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id={clocheId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="35%" stopColor="#CBD5E1" />
          <stop offset="70%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id={trayId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="50%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>

      {/* Soft Speed Ribbons trailing behind */}
      <g strokeLinecap="round" fill="none">
        <line
          className="ribbon-1"
          x1="36"
          y1="68"
          x2="6"
          y2="68"
          stroke="#93C5FD"
          strokeWidth="2.5"
        />
        <line
          className="ribbon-2"
          x1="42"
          y1="84"
          x2="14"
          y2="84"
          stroke="#FC8019"
          strokeWidth="2"
          opacity="0.7"
        />
        <line
          className="ribbon-3"
          x1="30"
          y1="100"
          x2="2"
          y2="100"
          stroke="#60A5FA"
          strokeWidth="2"
        />
      </g>

      {/* Trailing Blue & Gold Magic Sparkles */}
      <path
        className="twinkle-a"
        d="M26 42 L28 47 L33 49 L28 51 L26 56 L24 51 L19 49 L24 47 Z"
        fill="#FACC15"
      />
      <path
        className="twinkle-b"
        d="M44 26 L45.5 30 L49.5 31.5 L45.5 33 L44 37 L42.5 33 L38.5 31.5 L42.5 30 Z"
        fill="#38BDF8"
      />
      <circle className="twinkle-c" cx="18" cy="78" r="2.6" fill="#FC8019" />
      <circle className="twinkle-a" cx="38" cy="112" r="2.2" fill="#FACC15" />

      {/* Smooth S-Curve Translucent Magic Mist Tail (NO LAMP) */}
      <path
        d="M80 86 C64 98, 52 106, 26 112 C18 114, 14 118, 12 124 C24 126, 44 121, 58 114 C72 107, 86 101, 96 90 Z"
        fill={`url(#${tailId})`}
      />
      <path
        d="M62 110 C48 116, 36 118, 22 118"
        stroke="#93C5FD"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity="0.55"
      />

      {/* Left Arm (relaxed gracefully behind) */}
      <path
        d="M77 62 C64 68, 62 80, 74 84"
        stroke={`url(#${skinId})`}
        strokeWidth="10"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="67"
        y="76"
        width="9"
        height="4"
        rx="2"
        fill="#FACC15"
        transform="rotate(-18 71 78)"
      />

      {/* Torso with Crisp White Waiter Vest */}
      <path
        d="M74 56 C72 74, 78 90, 88 92 H108 C116 89, 121 74, 117 56 C106 49, 85 49, 74 56 Z"
        fill={`url(#${vestId})`}
        stroke="#CBD5E1"
        strokeWidth="1"
      />
      {/* Vest collar & golden buttons */}
      <path
        d="M89 54 L97 66 L106 54"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="1.2"
      />
      <circle cx="97" cy="72" r="1.8" fill="#FACC15" />
      <circle cx="97" cy="80" r="1.8" fill="#FACC15" />
      {/* Orange waiter bow tie */}
      <polygon points="97,56 90,52.5 90,59.5" fill="#FC8019" />
      <polygon points="97,56 104,52.5 104,59.5" fill="#FC8019" />
      <circle cx="97" cy="56" r="2.2" fill="#EA580C" />
      {/* Golden Waist Sash */}
      <path
        d="M82 88 Q98 94 114 88"
        stroke="#FACC15"
        strokeWidth="4.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Expressive Head & Top-Knot Swirl */}
      <path
        d="M96 20 C93 10, 108 8, 112 17 C106 18, 103 20, 101 23 Z"
        fill="#1D4ED8"
      />
      <ellipse cx="99" cy="21.5" rx="5.2" ry="2.3" fill="#FACC15" />
      <circle cx="99" cy="38" r="17.5" fill={`url(#${faceId})`} />
      {/* Tiny gold hoop earring */}
      <circle
        cx="81.5"
        cy="41.5"
        r="2.7"
        fill="none"
        stroke="#FACC15"
        strokeWidth="1.6"
      />
      {/* Expressive blinking eyes with catchlights */}
      <g className="genie-eye">
        <ellipse cx="94" cy="36" rx="2.7" ry="3.2" fill="#0F172A" />
        <circle cx="94.9" cy="34.9" r="1" fill="#FFFFFF" />
      </g>
      <g className="genie-eye">
        <ellipse cx="105.5" cy="36" rx="2.7" ry="3.2" fill="#0F172A" />
        <circle cx="106.4" cy="34.9" r="1" fill="#FFFFFF" />
      </g>
      {/* Soft cheek blush & warm smile */}
      <ellipse cx="89" cy="42" rx="2.6" ry="1.4" fill="#38BDF8" opacity="0.55" />
      <ellipse cx="110" cy="42" rx="2.6" ry="1.4" fill="#38BDF8" opacity="0.55" />
      <path
        d="M93.5 44.5 Q99.5 50 105.5 44.5"
        stroke="#0F172A"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Right Arm raised gracefully holding the silver cloche platter */}
      <path
        d="M114 61 C124 66, 134 64, 140 56"
        stroke={`url(#${skinId})`}
        strokeWidth="9.5"
        strokeLinecap="round"
        fill="none"
      />
      <rect
        x="131"
        y="55"
        width="9"
        height="4"
        rx="2"
        fill="#FACC15"
        transform="rotate(-38 135 57)"
      />

      {/* Gleaming Metallic Silver Cloche Platter */}
      <g transform="translate(142, 49)">
        <path
          className="steam-1"
          d="M-8 -28 Q-11 -33 -7 -38"
          stroke="#94A3B8"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />
        <path
          className="steam-2"
          d="M0 -30 Q3 -35 -1 -41"
          stroke="#FC8019"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />
        <path
          className="steam-3"
          d="M8 -27 Q5 -32 9 -37"
          stroke="#94A3B8"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
        />

        <circle
          cx="0"
          cy="-24"
          r="3.4"
          fill="#CBD5E1"
          stroke="#64748B"
          strokeWidth="0.9"
        />
        <path
          d="M-21 0 A21 21 0 0 1 21 0 Z"
          fill={`url(#${clocheId})`}
          stroke="#64748B"
          strokeWidth="0.9"
        />
        <path
          d="M-13 -6 A14 14 0 0 1 -3 -16"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
          fill="none"
          opacity="0.88"
        />
        <rect x="-25" y="0" width="50" height="4.8" rx="2.4" fill={`url(#${trayId})`} />
      </g>
    </svg>
  );
}

interface BurstDot {
  id: number;
  size: number;
  left: number;
  top: number;
  color: string;
  tx: number;
  ty: number;
}

function getStatusMessage(pct: number): string {
  if (pct >= 100) return "Welcome to Twiggy Genie!";
  if (pct >= 80) return "Almost ready to serve!";
  if (pct >= 42) return "Warming up your cravings...";
  return "Gliding your menu in...";
}

interface GenieWaiterSplashProps {
  city?: string;
  onDone?: () => void;
  loop?: boolean;
  durationMs?: number;
}

/** Full-screen Twiggy Genie loader — glides 0% -> 100% with shimmer bar and sparkle burst. */
export function GenieWaiterSplash({
  city,
  onDone,
  loop = false,
  durationMs = 2600,
}: GenieWaiterSplashProps) {
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);
  const [burstDots, setBurstDots] = useState<BurstDot[]>([]);
  const [trackWidth, setTrackWidth] = useState(540);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const moverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const measure = () => {
      if (stageRef.current) setTrackWidth(stageRef.current.clientWidth);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let removeTimer: ReturnType<typeof setTimeout> | null = null;
    let startTime = performance.now();
    let bursted = false;

    const easeInOutCubic = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const spawnBurst = () => {
      const colors = ["#FC8019", "#FF9F43", "#2563EB", "#38BDF8", "#FACC15"];
      const stageW = stageRef.current?.clientWidth ?? 540;
      const stageH = stageRef.current?.clientHeight ?? 140;
      const actorW = moverRef.current?.offsetWidth ?? 120;
      const maxX = Math.max(0, stageW - actorW);
      const originX = maxX + actorW * 0.65;
      const originY = stageH * 0.42;

      setBurstDots(
        Array.from({ length: 18 }, (_, i) => {
          const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
          const dist = 28 + Math.random() * 54;
          return {
            id: Date.now() + i,
            size: 4 + Math.random() * 6,
            left: originX,
            top: originY,
            color: colors[i % colors.length]!,
            tx: Math.cos(angle) * dist,
            ty: Math.sin(angle) * dist,
          };
        }),
      );
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const raw = Math.min(1, elapsed / durationMs);
      const eased = easeInOutCubic(raw);
      setProgress(eased);

      if (raw < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (loop) {
        startTime = performance.now();
        rafId = requestAnimationFrame(tick);
      } else if (!bursted) {
        bursted = true;
        spawnBurst();
        if (onDone) {
          hideTimer = setTimeout(() => {
            setFadingOut(true);
            removeTimer = setTimeout(onDone, 360);
          }, 520);
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (hideTimer) clearTimeout(hideTimer);
      if (removeTimer) clearTimeout(removeTimer);
    };
  }, [durationMs, loop, onDone]);

  const pct = Math.round(progress * 100);
  const actorWidth = moverRef.current?.offsetWidth ?? 120;
  const maxTravel = Math.max(0, trackWidth - actorWidth);
  const translateX = progress * maxTravel;

  return (
    <div
      role="status"
      aria-label="Loading Twiggy Genie"
      className={`fixed inset-0 z-[100] flex select-none items-center justify-center bg-gradient-to-b from-white to-[#FFFBF7] px-6 text-[#1F2430] transition-opacity duration-300 ${
        fadingOut ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="genie-ambient-aura pointer-events-none fixed inset-0" aria-hidden="true" />

      <div className="relative z-10 flex w-full max-w-[540px] flex-col items-center">
        {/* Clean Brand Wordmark */}
        <div className="mb-10 flex items-center gap-1.5 tracking-tight sm:mb-12">
          <span className="text-3xl font-extrabold text-[#1F2430] sm:text-4xl">
            Twiggy
          </span>
          <span className="text-3xl font-extrabold text-[#2563EB] sm:text-4xl">
            Genie
          </span>
          <span
            className="-mt-4 h-2 w-2 rounded-full bg-[#FC8019] shadow-[0_0_10px_rgba(252,128,25,0.55)]"
            aria-hidden="true"
          />
          {city && (
            <span className="ml-2 hidden rounded-full bg-[#F1F1F6] px-2.5 py-0.5 text-xs font-semibold text-[#5F6472] sm:inline">
              {city}
            </span>
          )}
        </div>

        {/* Hero Animation Stage */}
        <div
          ref={stageRef}
          className="relative flex h-[132px] w-full items-end overflow-visible sm:h-[148px]"
        >
          {/* Completion Sparkle Burst */}
          <div className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
            {burstDots.map((d) => (
              <span
                key={d.id}
                className="burst-particle"
                style={
                  {
                    width: `${d.size}px`,
                    height: `${d.size}px`,
                    left: `${d.left}px`,
                    top: `${d.top}px`,
                    backgroundColor: d.color,
                    "--tx": `${d.tx}px`,
                    "--ty": `${d.ty}px`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div
            ref={moverRef}
            className="absolute bottom-1 left-0 will-change-transform"
            style={{ transform: `translateX(${translateX.toFixed(2)}px)` }}
          >
            <div className="genie-loader-bob h-[112px] w-[112px] sm:h-[126px] sm:w-[126px]">
              <GenieWaiterSvg />
            </div>
          </div>
        </div>

        {/* Sleek 6px Swiggy-Orange Shimmer Progress Bar */}
        <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#F1F1F6]">
          <div
            className="progress-shimmer relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#FC8019] to-[#FF9F43] shadow-[0_0_12px_rgba(252,128,25,0.45)]"
            style={{ width: `${(progress * 100).toFixed(2)}%` }}
          />
        </div>

        {/* Single-Line Footer */}
        <div className="mt-3.5 flex w-full items-center justify-between gap-4 text-sm">
          <p className="font-medium text-[#5F6472] transition-opacity duration-200">
            {getStatusMessage(pct)}
          </p>
          <span className="font-bold tabular-nums text-[#FC8019]">{pct}%</span>
        </div>

        {onDone && !loop && (
          <button
            type="button"
            onClick={() => {
              setFadingOut(true);
              setTimeout(onDone, 220);
            }}
            className="mt-8 rounded-full border border-gray-200 bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#5F6472] shadow-xs transition hover:border-[#FC8019]/40 hover:text-[#FC8019]"
          >
            Skip →
          </button>
        )}
      </div>
    </div>
  );
}

interface GenieWaiterInlineProps {
  label?: string;
}

/** Studio-quality inline Twiggy Genie loader for page sections, modals, drawers, and data fetches. */
export function GenieWaiterInline({
  label = "Gliding your menu in...",
}: GenieWaiterInlineProps) {
  const [progress, setProgress] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const moverRef = useRef<HTMLDivElement | null>(null);
  const [trackWidth, setTrackWidth] = useState(320);

  useEffect(() => {
    const measure = () => {
      if (stageRef.current) setTrackWidth(stageRef.current.clientWidth);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let startTime = performance.now();
    const duration = 2200;

    const easeInOutCubic = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const tick = (now: number) => {
      const raw = ((now - startTime) % duration) / duration;
      setProgress(easeInOutCubic(raw));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const actorWidth = moverRef.current?.offsetWidth ?? 96;
  const maxTravel = Math.max(0, trackWidth - actorWidth);
  const translateX = progress * maxTravel;
  const pct = Math.round(progress * 100);

  return (
    <div
      role="status"
      aria-label={label}
      className="relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-b from-white to-[#FFFBF7] px-6 py-10 text-center"
    >
      <div className="genie-ambient-aura pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative z-10 flex w-full max-w-[380px] flex-col items-center">
        <div className="mb-3 flex items-center gap-1 tracking-tight">
          <span className="text-xl font-extrabold text-[#1F2430]">Twiggy</span>
          <span className="text-xl font-extrabold text-[#2563EB]">Genie</span>
          <span
            className="-mt-2.5 h-1.5 w-1.5 rounded-full bg-[#FC8019]"
            aria-hidden="true"
          />
        </div>

        <div
          ref={stageRef}
          className="relative flex h-[98px] w-full items-end overflow-visible"
        >
          <div
            ref={moverRef}
            className="absolute bottom-1 left-0 will-change-transform"
            style={{ transform: `translateX(${translateX.toFixed(2)}px)` }}
          >
            <div className="genie-loader-bob h-[90px] w-[96px]">
              <GenieWaiterSvg />
            </div>
          </div>
        </div>

        <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#F1F1F6]">
          <div
            className="progress-shimmer relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#FC8019] to-[#FF9F43] shadow-[0_0_10px_rgba(252,128,25,0.4)]"
            style={{ width: `${(progress * 100).toFixed(2)}%` }}
          />
        </div>

        <div className="mt-3 flex w-full items-center justify-between gap-3 text-xs">
          <p className="font-medium text-[#5F6472]">{label}</p>
          <span className="font-bold tabular-nums text-[#FC8019]">{pct}%</span>
        </div>
      </div>
    </div>
  );
}
