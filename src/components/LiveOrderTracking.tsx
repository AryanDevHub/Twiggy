"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Check, ChevronDown, MessageCircle, Phone, X } from "lucide-react";

export interface TrackingSubOrder {
  id: string;
  restaurantName: string;
  totalAmount: number;
  etaMinutes: number;
  itemsSummary?: string;
}

export interface TrackingFoodOrder {
  id: string;
  restaurantName: string;
  totalAmount: number;
  etaMinutes: number;
  status: string;
  deliveryAddress: string;
  subOrders?: TrackingSubOrder[];
}

export interface TrackingGroceryOrder {
  id: string;
  status: string;
  etaLabel: string;
  payableInr: number;
  walletUsedInr: number;
  discountInr: number;
  couponCode: string | null;
  deliveryAddress: string;
  paymentMethod: string;
  items: Array<{
    productName: string;
    unit: string;
    quantity: number;
    lineTotalInr: number;
  }>;
}

interface LiveOrderTrackingProps {
  foodOrder: TrackingFoodOrder | null;
  groceryOrder: TrackingGroceryOrder | null;
  paymentLabel: string;
  deliveryAddress: string;
  busy: boolean;
  onCancelGrocery: () => Promise<void>;
}

const DELIVERY_INSTRUCTIONS = [
  "🚪 Leave at door",
  "🔕 Avoid ringing bell",
  "📞 Call on arrival",
  "🛡️ Hand to guard",
] as const;

const ROUTE_PATH_D = "M 110 380 L 110 220 L 420 220 L 420 120 L 680 120";

function formatEta(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function LiveOrderTracking({
  foodOrder,
  groceryOrder,
  paymentLabel,
  deliveryAddress,
  busy,
  onCancelGrocery,
}: LiveOrderTrackingProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });

  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 3>(1);
  const speedRef = useRef<1 | 3>(1);
  const [progress, setProgress] = useState(0.08);

  const [selectedInstructions, setSelectedInstructions] = useState<string[]>([]);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const roadPathRef = useRef<SVGPathElement | null>(null);
  const [totalLen, setTotalLen] = useState(830);
  const [riderPose, setRiderPose] = useState({ x: 110, y: 380, angleDeg: -90 });

  const isAllCancelled = useMemo(() => {
    if (foodOrder && groceryOrder) {
      return foodOrder.status === "CANCELLED" && groceryOrder.status === "CANCELLED";
    }
    if (foodOrder) return foodOrder.status === "CANCELLED";
    return groceryOrder?.status === "CANCELLED";
  }, [foodOrder, groceryOrder]);

  const isGroceryCancelled = groceryOrder?.status === "CANCELLED";

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    speedRef.current = speedMultiplier;
  }, [speedMultiplier]);

  const etaMinutes = Math.max(foodOrder?.etaMinutes ?? 0, groceryOrder ? 14 : 0, 14);
  const totalEtaSeconds = Math.max(60, etaMinutes * 60);

  // Strict road-locked SVG path animation using getPointAtLength
  useEffect(() => {
    if (isAllCancelled) return;
    let rafId = 0;
    let lastTime = performance.now();
    let current = 0.08;

    const pathEl = roadPathRef.current;
    const len = pathEl ? pathEl.getTotalLength() : 830;
    if (len > 0) setTotalLen(len);

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      current += dt * 0.025 * speedRef.current;
      if (current > 1) current = 0;

      const el = roadPathRef.current;
      if (el) {
        const pathLen = el.getTotalLength();
        const dist = current * pathLen;
        const pt = el.getPointAtLength(dist);
        const lookAhead = el.getPointAtLength(Math.min(pathLen, dist + 2));
        const angleDeg =
          Math.atan2(lookAhead.y - pt.y, lookAhead.x - pt.x) * (180 / Math.PI);
        setRiderPose({ x: pt.x, y: pt.y, angleDeg });
      }
      setProgress(current);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isAllCancelled]);

  const dist = progress * totalLen;
  const remainingSeconds = Math.max(0, Math.round((1 - progress) * totalEtaSeconds));
  const kmRemaining = Math.max(0.1, (1 - progress) * 3.4).toFixed(1);
  const arriving = !isAllCancelled && progress >= 0.96;

  const turnInfo = useMemo(() => {
    if (isAllCancelled) {
      return {
        hint: "Order cancelled — rider dispatch stopped",
        sub: "Refund processed to original demo payment method",
        partnerStatus: "Dispatch cancelled",
        rotateDeg: 0,
      };
    }
    if (arriving) {
      return {
        hint: `Arriving at ${deliveryAddress || "your doorstep"}`,
        sub: "At your gate • Home Pin",
        partnerStatus: "Arriving at your doorstep!",
        rotateDeg: 0,
      };
    }
    if (dist < 160) {
      return {
        hint: "On 12th Main Rd • Turn right onto 100 Feet Rd in 300m",
        sub: `${kmRemaining} km remaining • Indiranagar GPS (demo)`,
        partnerStatus: "Heading north on 12th Main Rd",
        rotateDeg: 0,
      };
    }
    if (dist < 470) {
      return {
        hint: "On 100 Feet Rd • Turn left onto CMH Rd",
        sub: `${kmRemaining} km remaining • Indiranagar GPS (demo)`,
        partnerStatus: "Cruising east on 100 Feet Rd",
        rotateDeg: 90,
      };
    }
    if (dist < 570) {
      return {
        hint: "On CMH Rd • Turn right onto 2nd Stage Rd",
        sub: `${kmRemaining} km remaining • Indiranagar GPS (demo)`,
        partnerStatus: "Passing Indiranagar Metro on CMH Rd",
        rotateDeg: 0,
      };
    }
    return {
      hint: "On Indiranagar 2nd Stage Rd • Home ahead",
      sub: `${kmRemaining} km remaining • Indiranagar GPS (demo)`,
      partnerStatus: "Almost there on 2nd Stage Rd",
      rotateDeg: 90,
    };
  }, [arriving, deliveryAddress, dist, isAllCancelled, kmRemaining]);

  const routeLabel = useMemo(() => {
    const parts: string[] = [];
    if (foodOrder?.subOrders && foodOrder.subOrders.length > 0) {
      parts.push(...foodOrder.subOrders.map((s) => s.restaurantName));
    } else if (foodOrder?.restaurantName) {
      parts.push(foodOrder.restaurantName);
    }
    if (groceryOrder && !isGroceryCancelled) {
      parts.push("Genie Grocery");
    }
    const origin = parts.length > 0 ? parts.join(" + ") : "Genie Express Store";
    return `${origin} → Home`;
  }, [foodOrder, groceryOrder, isGroceryCancelled]);

  const pickupPillLabel = useMemo(() => {
    if (foodOrder?.subOrders && foodOrder.subOrders.length > 1) {
      return `${foodOrder.subOrders[0].restaurantName.split(" ")[0]} + ${foodOrder.subOrders.length - 1} more`;
    }
    if (foodOrder?.restaurantName) {
      return foodOrder.restaurantName.slice(0, 22);
    }
    return "Genie Express Store";
  }, [foodOrder]);

  const orderCount =
    (foodOrder?.subOrders && foodOrder.subOrders.length > 0
      ? foodOrder.subOrders.length
      : foodOrder
        ? 1
        : 0) + (groceryOrder ? 1 : 0);

  const combinedTotal =
    (foodOrder?.totalAmount ?? 0) +
    (groceryOrder && !isGroceryCancelled ? groceryOrder.payableInr : 0);

  const handleZoom = (delta: number) => {
    setZoom((z) => Math.min(2.0, Math.max(0.85, Number((z + delta).toFixed(2)))));
  };

  const handleRecenter = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    showToast("Map recentered on Arjun K.");
  };

  const toggleInstruction = (label: string) => {
    setSelectedInstructions((prev) => {
      const exists = prev.includes(label);
      if (!exists) showToast(`Saved: ${label}`);
      return exists ? prev.filter((item) => item !== label) : [...prev, label];
    });
  };

  const handleConfirmCancelGrocery = async () => {
    setCancelModalOpen(false);
    await onCancelGrocery();
    showToast("Grocery cancelled. Refund initiated to demo payment method!");
  };

  return (
    <div className="mx-auto w-full max-w-4xl pb-12 text-[#282C3F]">
      {/* 1. Interactive Vector Street Map (Indiranagar, Bengaluru) */}
      <section className="relative h-[320px] w-full select-none overflow-hidden rounded-2xl border border-[#E9E9EB] bg-[#F4F3EF] shadow-[0_6px_24px_rgba(40,44,63,0.08)] sm:h-[400px]">
        {/* Top-left route pill */}
        <div className="absolute left-3.5 top-3.5 z-20 inline-flex max-w-[66%] items-center gap-2 rounded-full border border-[#E9E9EB] bg-white/95 px-3.5 py-2 text-[11px] font-semibold text-[#282C3F] shadow-[0_4px_14px_rgba(40,44,63,0.1)] backdrop-blur sm:max-w-[70%] sm:text-xs">
          <svg
            className="h-3.5 w-3.5 shrink-0 text-[#FC8019]"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
          </svg>
          <span className="truncate">{routeLabel}</span>
        </div>

        {/* Top-right ETA countdown pill */}
        <div className="absolute right-3.5 top-3.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#1F2430]/95 px-3.5 py-2 text-xs font-bold tabular-nums text-white shadow-[0_4px_14px_rgba(40,44,63,0.2)] backdrop-blur">
          <span
            className={`h-2 w-2 rounded-full ${
              isAllCancelled ? "bg-red-500" : "live-dot bg-[#1BA672]"
            }`}
          />
          {isAllCancelled ? (
            <span className="text-red-300">Cancelled</span>
          ) : (
            <>
              <span>ETA</span>
              <span className="font-mono text-emerald-300">
                {arriving ? "Arriving" : formatEta(remainingSeconds)}
              </span>
            </>
          )}
        </div>

        {/* Bottom-left dynamic turn-by-turn hint */}
        <div className="absolute bottom-3.5 left-3.5 z-20 flex max-w-[74%] items-center gap-2 rounded-xl border border-[#E9E9EB] bg-white/95 px-3.5 py-2 shadow-[0_4px_14px_rgba(40,44,63,0.12)] backdrop-blur sm:max-w-[62%]">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#FC8019]">
            <svg
              className="h-4 w-4 transition-transform duration-300"
              style={{ transform: `rotate(${turnInfo.rotateDeg}deg)` }}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="19" x2="12" y2="5" />
              <polyline points="5 12 12 5 19 12" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold text-[#282C3F] sm:text-xs">
              {turnInfo.hint}
            </p>
            <p className="text-[10px] font-medium tabular-nums text-[#686B78]">
              {turnInfo.sub}
            </p>
          </div>
        </div>

        {/* Bottom-right map controls: 1x/3x speed, Zoom +/-, Recenter */}
        <div className="absolute bottom-3.5 right-3.5 z-20 flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next: 1 | 3 = speedMultiplier === 1 ? 3 : 1;
              setSpeedMultiplier(next);
              showToast(
                next === 3 ? "Demo speed: 3x faster" : "Demo speed: 1x normal",
              );
            }}
            title="Toggle Demo Speed (1x / 3x)"
            className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#E9E9EB] text-[11px] font-extrabold shadow-[0_4px_14px_rgba(40,44,63,0.1)] transition ${
              speedMultiplier === 3
                ? "bg-[#FC8019] text-white"
                : "bg-white/95 text-[#282C3F] hover:bg-white"
            }`}
          >
            {speedMultiplier}x
          </button>

          <div className="flex flex-col overflow-hidden rounded-xl border border-[#E9E9EB] bg-white/95 shadow-[0_4px_14px_rgba(40,44,63,0.1)] backdrop-blur">
            <button
              type="button"
              onClick={() => handleZoom(0.2)}
              aria-label="Zoom in"
              className="flex h-8 w-9 items-center justify-center border-b border-[#E9E9EB] text-base font-bold text-[#282C3F] transition hover:bg-gray-100"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => handleZoom(-0.2)}
              aria-label="Zoom out"
              className="flex h-8 w-9 items-center justify-center text-base font-bold text-[#282C3F] transition hover:bg-gray-100"
            >
              −
            </button>
          </div>

          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter map"
            title="Recenter map"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E9E9EB] bg-white/95 text-[#282C3F] shadow-[0_4px_14px_rgba(40,44,63,0.1)] backdrop-blur transition hover:bg-gray-100"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
          </button>
        </div>

        {/* Zoomable / Pannable Map Viewport */}
        <div
          className="h-full w-full cursor-grab active:cursor-grabbing"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center center",
            transition: dragRef.current.active
              ? "none"
              : "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)",
          }}
          onPointerDown={(e) => {
            dragRef.current = {
              active: true,
              startX: e.clientX - pan.x,
              startY: e.clientY - pan.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            setPan({
              x: Math.max(-180, Math.min(180, e.clientX - dragRef.current.startX)),
              y: Math.max(-120, Math.min(120, e.clientY - dragRef.current.startY)),
            });
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
        >
          <svg
            viewBox="0 0 800 480"
            preserveAspectRatio="xMidYMid slice"
            className="block h-full w-full"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <filter id="tgRouteGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="tgBldgShadow" x="-10%" y="-10%" width="130%" height="130%">
                <feDropShadow
                  dx="0"
                  dy="1.5"
                  stdDeviation="1"
                  floodColor="#282C3F"
                  floodOpacity="0.06"
                />
              </filter>
            </defs>

            {/* Urban Ground */}
            <rect width="800" height="480" fill="#F4F3EF" />

            {/* Water Channel */}
            <path
              d="M 0 432 Q 180 404, 360 426 T 720 408 L 800 402 L 800 480 L 0 480 Z"
              fill="#CFE3F7"
            />
            <path
              d="M 0 440 Q 180 412, 360 434 T 720 416 L 800 410"
              fill="none"
              stroke="#B7D4F0"
              strokeWidth="2"
            />

            {/* Parks */}
            <g fill="#D8EDD6">
              <rect x="145" y="255" width="128" height="106" rx="10" />
              <rect x="462" y="22" width="182" height="72" rx="10" />
              <rect x="572" y="256" width="175" height="110" rx="10" />
            </g>
            <g fill="#B3DBAE" opacity="0.9">
              <circle cx="170" cy="282" r="7" />
              <circle cx="204" cy="276" r="6" />
              <circle cx="240" cy="290" r="8" />
              <circle cx="182" cy="322" r="7" />
              <circle cx="222" cy="332" r="9" />
              <circle cx="250" cy="340" r="5" />
              <circle cx="492" cy="46" r="7" />
              <circle cx="534" cy="58" r="8" />
              <circle cx="578" cy="44" r="6" />
              <circle cx="614" cy="64" r="7" />
              <circle cx="602" cy="288" r="8" />
              <circle cx="645" cy="278" r="6" />
              <circle cx="696" cy="294" r="9" />
              <circle cx="618" cy="330" r="7" />
              <circle cx="668" cy="338" r="8" />
              <circle cx="716" cy="326" r="6" />
            </g>

            {/* Building Footprints */}
            <g
              fill="#E6E4DD"
              stroke="#DCDAD3"
              strokeWidth="0.7"
              filter="url(#tgBldgShadow)"
            >
              <rect x="18" y="34" width="66" height="58" rx="4" />
              <rect x="18" y="138" width="66" height="58" rx="4" />
              <rect x="18" y="246" width="66" height="48" rx="4" />
              <rect x="18" y="310" width="66" height="62" rx="4" />
              <rect x="138" y="36" width="54" height="54" rx="4" />
              <rect x="206" y="36" width="68" height="54" rx="4" />
              <rect x="302" y="36" width="90" height="54" rx="4" />
              <rect x="138" y="142" width="64" height="52" rx="4" />
              <rect x="216" y="142" width="56" height="52" rx="4" />
              <rect x="304" y="142" width="88" height="52" rx="4" />
              <rect x="302" y="250" width="90" height="44" rx="4" />
              <rect x="302" y="308" width="42" height="54" rx="4" />
              <rect x="354" y="308" width="38" height="54" rx="4" />
              <rect x="448" y="142" width="84" height="52" rx="4" />
              <rect x="548" y="142" width="76" height="52" rx="4" />
              <rect x="644" y="142" width="62" height="52" rx="4" />
              <rect x="720" y="142" width="60" height="52" rx="4" />
              <rect x="448" y="250" width="94" height="52" rx="4" />
              <rect x="448" y="316" width="94" height="48" rx="4" />
              <rect x="670" y="36" width="110" height="56" rx="4" />
            </g>

            {/* Road Casing */}
            <g stroke="#DCDAD3" strokeLinecap="square" strokeLinejoin="round" fill="none">
              <line x1="110" y1="0" x2="110" y2="412" strokeWidth="26" />
              <line x1="0" y1="220" x2="800" y2="220" strokeWidth="28" />
              <line x1="420" y1="0" x2="420" y2="416" strokeWidth="26" />
              <line x1="0" y1="120" x2="800" y2="120" strokeWidth="24" />
              <line x1="286" y1="0" x2="286" y2="400" strokeWidth="18" />
              <line x1="556" y1="120" x2="556" y2="395" strokeWidth="18" />
              <line x1="0" y1="380" x2="800" y2="380" strokeWidth="18" />
            </g>

            {/* White Road Fill */}
            <g stroke="#FFFFFF" strokeLinecap="square" strokeLinejoin="round" fill="none">
              <line x1="110" y1="0" x2="110" y2="412" strokeWidth="22" />
              <line x1="0" y1="220" x2="800" y2="220" strokeWidth="24" />
              <line x1="420" y1="0" x2="420" y2="416" strokeWidth="22" />
              <line x1="0" y1="120" x2="800" y2="120" strokeWidth="20" />
              <line x1="286" y1="0" x2="286" y2="400" strokeWidth="14" />
              <line x1="556" y1="120" x2="556" y2="395" strokeWidth="14" />
              <line x1="0" y1="380" x2="800" y2="380" strokeWidth="14" />
            </g>

            {/* Dashed Centerline on 100 Feet Rd */}
            <line
              x1="0"
              y1="220"
              x2="800"
              y2="220"
              stroke="#E5E3DC"
              strokeWidth="1.5"
              strokeDasharray="10 10"
            />

            {/* Street Labels */}
            <text
              x="110"
              y="315"
              textAnchor="middle"
              fill="#6B6E7A"
              fontSize="10"
              fontWeight="700"
              transform="rotate(-90 110 315)"
              className="map-label"
            >
              12th Main Rd
            </text>
            <text
              x="265"
              y="216"
              textAnchor="middle"
              fill="#4B5563"
              fontSize="10.5"
              fontWeight="700"
              className="map-label"
            >
              100 Feet Rd
            </text>
            <text
              x="640"
              y="216"
              textAnchor="middle"
              fill="#4B5563"
              fontSize="10.5"
              fontWeight="700"
              className="map-label"
            >
              100 Feet Rd
            </text>
            <text
              x="420"
              y="310"
              textAnchor="middle"
              fill="#6B6E7A"
              fontSize="10"
              fontWeight="700"
              transform="rotate(-90 420 310)"
              className="map-label"
            >
              CMH Rd
            </text>
            <text
              x="550"
              y="116"
              textAnchor="middle"
              fill="#6B6E7A"
              fontSize="9.5"
              fontWeight="700"
              className="map-label"
            >
              Indiranagar 2nd Stage Rd
            </text>
            <text
              x="286"
              y="75"
              textAnchor="middle"
              fill="#8B8E99"
              fontSize="9"
              fontWeight="600"
              transform="rotate(-90 286 75)"
              className="map-label"
            >
              6th Cross Rd
            </text>

            {/* Landmark Badges */}
            <g transform="translate(420, 74)">
              <rect
                x="-56"
                y="-11"
                width="112"
                height="22"
                rx="11"
                fill="#FFFFFF"
                stroke="#D1D5DB"
                strokeWidth="1"
              />
              <circle cx="-43" cy="0" r="6" fill="#6D28D9" />
              <text
                x="-43"
                y="3"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="8"
                fontWeight="800"
              >
                M
              </text>
              <text x="-32" y="3.5" fill="#374151" fontSize="9" fontWeight="700">
                Indiranagar Metro
              </text>
            </g>

            <g transform="translate(210, 108)">
              <rect
                x="-42"
                y="-10"
                width="84"
                height="20"
                rx="10"
                fill="#FFFFFF"
                stroke="#D1D5DB"
                strokeWidth="1"
              />
              <circle cx="-30" cy="0" r="5.5" fill="#EF4444" />
              <text
                x="-30"
                y="3"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="8"
                fontWeight="800"
              >
                H
              </text>
              <text x="-20" y="3.2" fill="#374151" fontSize="8.5" fontWeight="700">
                ESI Hospital
              </text>
            </g>

            {/* Road-locked Route */}
            <path
              ref={roadPathRef}
              d={ROUTE_PATH_D}
              fill="none"
              stroke="#FC8019"
              strokeWidth="9"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.16"
            />
            <path
              d={ROUTE_PATH_D}
              fill="none"
              stroke="#FC8019"
              strokeWidth="4"
              strokeDasharray="8 8"
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity="0.55"
            />
            {!isAllCancelled && (
              <path
                d={ROUTE_PATH_D}
                fill="none"
                stroke="#FC8019"
                strokeWidth="5"
                strokeLinejoin="round"
                strokeLinecap="round"
                filter="url(#tgRouteGlow)"
                strokeDasharray={totalLen}
                strokeDashoffset={totalLen * (1 - progress)}
              />
            )}

            {/* Pickup Pin */}
            <g transform="translate(110, 380)">
              <ellipse cx="0" cy="4" rx="10" ry="3.5" fill="#282C3F" opacity="0.24" />
              <circle r="14" fill="#282C3F" stroke="#FFFFFF" strokeWidth="3" />
              <circle r="4.5" fill="#FC8019" />
              <g transform="translate(18, -10)">
                <rect
                  x="0"
                  y="-11"
                  width="136"
                  height="22"
                  rx="11"
                  fill="#282C3F"
                  opacity="0.94"
                />
                <text
                  x="68"
                  y="3.5"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="9"
                  fontWeight="600"
                >
                  {pickupPillLabel}
                </text>
              </g>
            </g>

            {/* Home Drop Pin */}
            <g transform="translate(680, 120)">
              <circle r="18" fill="#1BA672" opacity="0.35" className="home-pulse" />
              <ellipse cx="0" cy="4" rx="10" ry="3.5" fill="#282C3F" opacity="0.22" />
              <circle r="14.5" fill="#1BA672" stroke="#FFFFFF" strokeWidth="3" />
              <g
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                transform="translate(-6.5, -7) scale(0.55)"
              >
                <path d="M3 11l9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </g>
              <g transform="translate(0, -28)">
                <rect x="-36" y="-10" width="72" height="20" rx="10" fill="#1BA672" />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  Home
                </text>
              </g>
            </g>

            {/* Animated Top-Down Scooty Delivery Rider */}
            {!isAllCancelled && (
              <g transform={`translate(${riderPose.x}, ${riderPose.y})`}>
                <circle r="24" fill="#FC8019" opacity="0.24" className="rider-radar" />
                <circle
                  r="17"
                  fill="#FFFFFF"
                  stroke="#FC8019"
                  strokeWidth="2"
                  opacity="0.96"
                />
                <g transform={`rotate(${riderPose.angleDeg})`}>
                  <polygon points="10,-3 26,-9 26,9 10,3" fill="#FDE047" opacity="0.32" />
                  <ellipse cx="11.5" cy="0" rx="2" ry="3.2" fill="#FEF08A" />
                  <rect x="6.5" y="-2.2" width="5.5" height="4.4" rx="2" fill="#1F2937" />
                  <rect x="-12" y="-2.6" width="6" height="5.2" rx="2" fill="#1F2937" />
                  <path
                    d="M -9.5 -4.8 L 5.5 -4.8 C 9.2 -4.8 11.2 -2.6 11.2 0 C 11.2 2.6 9.2 4.8 5.5 4.8 L -9.5 4.8 C -11.2 4.8 -12.2 3.2 -12.2 0 C -12.2 -3.2 -11.2 -4.8 -9.5 -4.8 Z"
                    fill="#374151"
                  />
                  <path
                    d="M 3.2 -4.4 L 7.8 -3.4 C 9.8 -2.8 10.6 -1.5 10.6 0 C 10.6 1.5 9.8 2.8 7.8 3.4 L 3.2 4.4 Z"
                    fill="#FC8019"
                  />
                  <line
                    x1="6.2"
                    y1="-8.2"
                    x2="6.2"
                    y2="8.2"
                    stroke="#1F2937"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <line
                    x1="6.2"
                    y1="-7.2"
                    x2="4.2"
                    y2="-9.6"
                    stroke="#374151"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="6.2"
                    y1="7.2"
                    x2="4.2"
                    y2="9.6"
                    stroke="#374151"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="3.8"
                    cy="-9.9"
                    r="1.4"
                    fill="#94A3B8"
                    stroke="#1F2937"
                    strokeWidth="0.6"
                  />
                  <circle
                    cx="3.8"
                    cy="9.9"
                    r="1.4"
                    fill="#94A3B8"
                    stroke="#1F2937"
                    strokeWidth="0.6"
                  />
                  <rect
                    x="-13.6"
                    y="-6.2"
                    width="8.6"
                    height="12.4"
                    rx="2"
                    fill="#FC8019"
                    stroke="#FFFFFF"
                    strokeWidth="1.1"
                  />
                  <line
                    x1="-10.8"
                    y1="-5.2"
                    x2="-10.8"
                    y2="5.2"
                    stroke="#FFFFFF"
                    strokeWidth="0.8"
                    opacity="0.55"
                  />
                  <rect
                    x="-9.6"
                    y="-2.2"
                    width="2.2"
                    height="4.4"
                    rx="0.6"
                    fill="#FFFFFF"
                    opacity="0.9"
                  />
                  <path
                    d="M 1.2 -5.8 L 5.6 -6.2 M 1.2 5.8 L 5.6 6.2"
                    stroke="#FC8019"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                  <ellipse
                    cx="0.2"
                    cy="0"
                    rx="4.2"
                    ry="6.2"
                    fill="#FC8019"
                    stroke="#EA580C"
                    strokeWidth="0.7"
                  />
                  <circle
                    cx="0.8"
                    cy="0"
                    r="4.1"
                    fill="#FFFFFF"
                    stroke="#FC8019"
                    strokeWidth="1"
                  />
                  <path
                    d="M -2.2 -1.2 L 1.6 -1.2 L 1.6 1.2 L -2.2 1.2 Z"
                    fill="#FC8019"
                    opacity="0.85"
                  />
                  <path
                    d="M 3.2 -2.6 A 3.4 3.4 0 0 1 3.2 2.6"
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </g>
              </g>
            )}
          </svg>
        </div>
      </section>

      {/* 2. Live Status & ETA Card (overlapping map edge) */}
      <section className="relative z-10 mx-1 -mt-5 rounded-2xl border border-[#E9E9EB] bg-white p-5 shadow-[0_8px_28px_rgba(40,44,63,0.07)] sm:mx-3 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border ${
                isAllCancelled
                  ? "border-red-200 bg-red-50 text-red-600"
                  : "border-emerald-200/80 bg-emerald-50 text-[#1BA672]"
              }`}
            >
              {isAllCancelled ? (
                <X className="h-5 w-5" />
              ) : (
                <Check className="h-5 w-5" strokeWidth={2.6} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold tracking-tight text-[#282C3F] sm:text-xl">
                {isAllCancelled
                  ? "Order Cancelled & Refunded"
                  : isGroceryCancelled
                    ? "Food Active · Grocery Cancelled & Refunded"
                    : "Order Confirmed & Rider Assigned!"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#686B78]">
                {foodOrder && (
                  <>
                    {foodOrder.subOrders && foodOrder.subOrders.length > 1 ? (
                      <>
                        Food Orders:{" "}
                        {foodOrder.subOrders.map((s, idx) => (
                          <span key={s.id}>
                            {idx > 0 ? ", " : ""}
                            <span className="font-mono font-semibold text-[#282C3F]">
                              {s.id}
                            </span>{" "}
                            <span className="text-[#686B78]">({s.restaurantName})</span>
                          </span>
                        ))}
                      </>
                    ) : (
                      <>
                        Food Order:{" "}
                        <span className="font-mono font-semibold text-[#282C3F]">
                          {foodOrder.id}
                        </span>{" "}
                        <span className="text-[#686B78]">({foodOrder.restaurantName})</span>
                      </>
                    )}
                  </>
                )}
                {foodOrder && groceryOrder && <br className="hidden sm:inline" />}
                {foodOrder && groceryOrder && <span className="sm:hidden"> · </span>}
                {groceryOrder && (
                  <>
                    Grocery Order:{" "}
                    <span className="font-mono font-semibold text-[#282C3F]">
                      {groceryOrder.id}
                    </span>
                    {isGroceryCancelled && (
                      <span className="ml-1 font-semibold text-red-600">(Cancelled)</span>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-orange-200/80 bg-orange-50 px-3 py-1.5 text-xs font-bold text-[#FC8019]">
            ✨ Paid via {paymentLabel}
          </span>
        </div>

        {/* 4-Step Segmented Live Progress Bar */}
        <div className="mt-5 grid grid-cols-4 gap-2 sm:gap-3">
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isAllCancelled ? "bg-red-500" : "bg-[#1BA672]"
                }`}
                style={{ width: "100%" }}
              />
            </div>
            <p
              className={`mt-1.5 text-[11px] font-bold sm:text-xs ${
                isAllCancelled ? "text-red-600" : "text-[#1BA672]"
              }`}
            >
              {isAllCancelled ? "Cancelled" : "Confirmed"}
            </p>
          </div>
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div
                className="h-full rounded-full bg-[#1BA672] transition-all duration-300"
                style={{ width: isAllCancelled ? "0%" : "100%" }}
              />
            </div>
            <p
              className={`mt-1.5 text-[11px] sm:text-xs ${
                isAllCancelled ? "font-semibold text-[#686B78]" : "font-bold text-[#1BA672]"
              }`}
            >
              Preparing
            </p>
          </div>
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  arriving ? "bg-[#1BA672]" : "bg-[#FC8019]"
                }`}
                style={{
                  width: isAllCancelled
                    ? "0%"
                    : arriving
                      ? "100%"
                      : `${Math.min(100, Math.round(progress * 100))}%`,
                }}
              />
            </div>
            <p
              className={`mt-1.5 text-[11px] sm:text-xs ${
                isAllCancelled
                  ? "font-semibold text-[#686B78]"
                  : arriving
                    ? "font-bold text-[#1BA672]"
                    : "font-bold text-[#FC8019]"
              }`}
            >
              Out for Delivery
            </p>
          </div>
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div
                className="h-full rounded-full bg-[#1BA672] transition-all duration-300"
                style={{ width: arriving ? "100%" : "0%" }}
              />
            </div>
            <p
              className={`mt-1.5 text-[11px] sm:text-xs ${
                arriving ? "font-bold text-[#1BA672]" : "font-semibold text-[#686B78]"
              }`}
            >
              Arriving
            </p>
          </div>
        </div>
      </section>

      {/* 3. Delivery Partner Card */}
      <section className="mx-1 mt-4 rounded-2xl border border-[#E9E9EB] bg-white p-5 shadow-[0_4px_18px_rgba(40,44,63,0.04)] sm:mx-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="relative shrink-0">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-orange-200/70 bg-orange-50 text-[#FC8019] sm:h-14 sm:w-14">
                <svg
                  className="h-6 w-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="6.5" cy="17.5" r="2.5" />
                  <circle cx="17.5" cy="17.5" r="2.5" />
                  <path d="M9 17.5h6l2-6h-5.5l-2-3.5H7.5" />
                  <path d="M13 5.5h3" />
                </svg>
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 rounded-full border border-white bg-[#1BA672] px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                4.9★
              </span>
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#282C3F] sm:text-base">
                Arjun K. <span className="font-medium text-[#686B78]">• Delivery Partner</span>
              </p>
              <p className="mt-0.5 text-xs text-[#686B78]">
                Insulated hot bag •{" "}
                <span className="font-mono font-semibold text-[#282C3F]">KA 03 HV 4821</span>
              </p>
              <p
                className={`mt-0.5 text-xs font-semibold ${
                  isAllCancelled ? "text-red-600" : "text-[#1BA672]"
                }`}
              >
                {turnInfo.partnerStatus}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => showToast("Calling Arjun K. (demo simulation)...")}
              aria-label="Call Arjun K."
              className="flex h-10 w-10 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-50 text-[#1BA672] transition hover:bg-emerald-100"
            >
              <Phone className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => showToast("Opening chat with Arjun K. (demo simulation)...")}
              aria-label="Message Arjun K."
              className="flex h-10 w-10 items-center justify-center rounded-full border border-orange-200/80 bg-orange-50 text-[#FC8019] transition hover:bg-orange-100"
            >
              <MessageCircle className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Selectable Delivery Instruction Chips */}
        <div className="mt-4 border-t border-[#E9E9EB] pt-3.5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#686B78]">
            Delivery Instructions
          </p>
          <div className="flex flex-wrap gap-2">
            {DELIVERY_INSTRUCTIONS.map((chip) => {
              const active = selectedInstructions.includes(chip);
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => toggleInstruction(chip)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#FC8019] bg-orange-50 text-[#FC8019]"
                      : "border-[#E9E9EB] bg-gray-50 text-[#282C3F] hover:border-[#FC8019] hover:text-[#FC8019]"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Collapsible Order Summary & Payment Details */}
      <section className="mx-1 mt-4 overflow-hidden rounded-2xl border border-[#E9E9EB] bg-white shadow-[0_4px_18px_rgba(40,44,63,0.04)] sm:mx-3">
        <button
          type="button"
          onClick={() => setSummaryOpen((o) => !o)}
          className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-gray-50/70"
        >
          <div>
            <p className="text-sm font-bold text-[#282C3F] sm:text-base">
              Order Summary &amp; Payment Details
            </p>
            <p className="mt-0.5 text-xs text-[#686B78]">
              {orderCount} unified {orderCount === 1 ? "order" : "orders"} • ₹
              {combinedTotal.toFixed(0)} paid via {paymentLabel}
            </p>
          </div>
          <ChevronDown
            className={`h-5 w-5 text-[#686B78] transition-transform duration-300 ${
              summaryOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        <AnimatePresence initial={false}>
          {summaryOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24 }}
              className="overflow-hidden"
            >
              <div className="divide-y divide-[#E9E9EB] border-t border-[#E9E9EB] px-5 pb-5 text-xs sm:text-sm">
                {foodOrder?.subOrders && foodOrder.subOrders.length > 0 ? (
                  foodOrder.subOrders.map((sub) => (
                    <div key={sub.id} className="flex justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-bold text-[#282C3F]">{sub.restaurantName}</p>
                        {sub.itemsSummary && (
                          <p className="mt-0.5 text-xs text-[#686B78]">{sub.itemsSummary}</p>
                        )}
                        <p className="mt-1 font-mono text-[11px] text-gray-500">{sub.id}</p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums text-[#282C3F]">
                        ₹{sub.totalAmount}
                      </span>
                    </div>
                  ))
                ) : foodOrder ? (
                  <div className="flex justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-bold text-[#282C3F]">{foodOrder.restaurantName}</p>
                      <p className="mt-1 font-mono text-[11px] text-gray-500">{foodOrder.id}</p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-[#282C3F]">
                      ₹{foodOrder.totalAmount}
                    </span>
                  </div>
                ) : null}

                {groceryOrder && (
                  <div className="flex justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-bold text-[#282C3F]">
                        Grocery Order
                        {isGroceryCancelled && (
                          <span className="ml-2 text-xs font-semibold text-red-600">
                            (Cancelled)
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-[#686B78]">
                        {groceryOrder.items
                          .map((i) => `${i.quantity}× ${i.productName}`)
                          .join(", ")}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-gray-500">
                        {groceryOrder.id}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums text-[#282C3F]">
                      ₹{groceryOrder.payableInr}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 text-sm">
                  <span className="font-semibold text-[#686B78]">
                    Total Paid ({paymentLabel})
                  </span>
                  <span className="font-bold tabular-nums text-[#1BA672]">
                    ₹{combinedTotal.toFixed(0)} ✓
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 5. Action Buttons Row */}
      <div className="mx-1 mt-5 flex flex-wrap items-center gap-3 sm:mx-3">
        <Link
          href="/"
          className="flex-1 rounded-xl bg-[#282C3F] px-5 py-3 text-center text-xs font-bold text-white shadow-sm transition hover:bg-[#1b1e2b] sm:flex-none sm:text-sm"
        >
          Back to Restaurants
        </Link>
        <Link
          href="/grocery"
          className="flex-1 rounded-xl border border-gray-300 bg-white px-5 py-3 text-center text-xs font-bold text-[#282C3F] transition hover:bg-gray-50 sm:flex-none sm:text-sm"
        >
          Shop More Groceries
        </Link>
        {groceryOrder && !isGroceryCancelled && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setCancelModalOpen(true)}
            className="w-full rounded-xl border border-red-300 bg-white px-5 py-3 text-xs font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50 sm:w-auto sm:text-sm"
          >
            Cancel Grocery &amp; Refund
          </button>
        )}
      </div>

      {/* Cancel Grocery & Refund Confirmation Modal */}
      <AnimatePresence>
        {cancelModalOpen && groceryOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="w-full max-w-md rounded-2xl border border-[#E9E9EB] bg-white p-6 shadow-2xl"
            >
              <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-[#282C3F]">
                Cancel Grocery &amp; Refund?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#686B78]">
                This will cancel only Grocery Order{" "}
                <span className="font-mono font-semibold text-[#282C3F]">
                  {groceryOrder.id}
                </span>{" "}
                and initiate a{" "}
                <strong className="text-[#282C3F]">
                  ₹{groceryOrder.payableInr} demo refund
                </strong>
                . Any restaurant food orders will continue uninterrupted.
              </p>
              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  className="rounded-xl border border-[#E9E9EB] bg-white px-4 py-2 text-sm font-semibold text-[#282C3F] transition hover:bg-gray-50"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmCancelGrocery()}
                  className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  Confirm Refund
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* In-app Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#282C3F] px-4 py-2.5 text-xs font-semibold text-white shadow-lg sm:text-sm"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
