"use client";

import { useState } from "react";
import { motion } from "framer-motion";

/**
 * Editorial isometric hairline serving-cloche over a kitchen pass,
 * rendered in warm espresso ink and terracotta chili stroke on cream paper.
 */
export function HairlineWelcome() {
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    setPointer({ x: nx, y: ny });
  };

  const handleLeave = () => {
    setHovered(false);
    setPointer({ x: 0, y: 0 });
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={handleLeave}
      className="relative mx-auto flex h-44 w-72 cursor-crosshair items-center justify-center select-none"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 320 200"
        className="h-full w-full overflow-visible"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Isometric kitchen pass slab */}
        <g stroke="rgba(28, 25, 23, 0.24)" strokeWidth="1.2">
          <path d="M160 172 L52 126 L160 80 L268 126 Z" fill="#F3EFE9" fillOpacity="0.65" />
          <path d="M52 126 L52 138 L160 184 L268 138 L268 126" fill="#EBE5DC" fillOpacity="0.6" />
          <line x1="160" y1="172" x2="160" y2="184" />
          <path
            d="M160 156 L86 125 L160 94 L234 125 Z"
            stroke="rgba(28, 25, 23, 0.1)"
            strokeDasharray="3 4"
          />
        </g>

        {/* Plated dish rings */}
        <motion.g
          animate={{ x: pointer.x * 3, y: pointer.y * 1.5 }}
          transition={{ type: "spring", stiffness: 220, damping: 24 }}
        >
          <ellipse
            cx="160"
            cy="126"
            rx="56"
            ry="24"
            fill="#FFFFFF"
            stroke="rgba(28, 25, 23, 0.45)"
            strokeWidth="1.25"
          />
          <ellipse
            cx="160"
            cy="126"
            rx="38"
            ry="15.5"
            stroke="rgba(234, 88, 12, 0.65)"
            strokeWidth="1.15"
          />
          <ellipse
            cx="160"
            cy="124"
            rx="16"
            ry="6.5"
            stroke="rgba(28, 25, 23, 0.28)"
            strokeWidth="1"
          />
        </motion.g>

        {/* Lifted serving cloche dome */}
        <motion.g
          animate={{
            x: pointer.x * 8,
            y: (hovered ? -26 : -10) + pointer.y * 5,
            rotate: pointer.x * 2.5,
          }}
          transition={{ type: "spring", stiffness: 180, damping: 20 }}
          style={{ transformOrigin: "160px 100px" }}
        >
          <path
            d="M108 112 C108 66, 212 66, 212 112"
            fill="#FAF8F5"
            fillOpacity="0.9"
            stroke={hovered ? "#EA580C" : "rgba(28, 25, 23, 0.85)"}
            strokeWidth="1.4"
          />
          <path
            d="M132 116 C134 78, 150 70, 160 69"
            stroke={hovered ? "rgba(217, 119, 6, 0.7)" : "rgba(28, 25, 23, 0.22)"}
            strokeWidth="1"
          />
          <ellipse
            cx="160"
            cy="112"
            rx="52"
            ry="20"
            fill="#FAF8F5"
            stroke={hovered ? "#EA580C" : "rgba(28, 25, 23, 0.75)"}
            strokeWidth="1.35"
          />
          <circle
            cx="160"
            cy="64"
            r="5.5"
            fill="#FAF8F5"
            stroke={hovered ? "#EA580C" : "rgba(28, 25, 23, 0.85)"}
            strokeWidth="1.35"
          />
          <line
            x1="160"
            y1="69.5"
            x2="160"
            y2="75"
            stroke={hovered ? "#EA580C" : "rgba(28, 25, 23, 0.65)"}
            strokeWidth="1.2"
          />
        </motion.g>

        {/* Warm chili aroma wisps */}
        <motion.g
          stroke="#EA580C"
          strokeWidth="1.2"
          animate={{ opacity: hovered ? 0.85 : 0.28, y: hovered ? -6 : 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <path d="M144 120 C140 112, 148 106, 144 98" />
          <path d="M160 118 C156 108, 164 102, 160 92" />
          <path d="M176 120 C172 112, 180 106, 176 98" />
        </motion.g>
      </svg>
    </div>
  );
}
