"use client";

import { motion } from "motion/react";

export type GenieExpression = "idle" | "listening" | "thinking" | "happy";

interface GenieMascotProps {
  expression: GenieExpression;
  size?: number;
}

/**
 * Expressive SVG Blue Genie mascot animated with motion/react.
 * Supports idle bob + blink, listening tilt + ripples, thinking orbital ring,
 * and happy bounce + curved smiling eyes when items are added to cart.
 */
export function GenieMascot({ expression, size = 44 }: GenieMascotProps) {
  const isHappy = expression === "happy";
  const isListening = expression === "listening";
  const isThinking = expression === "thinking";

  return (
    <motion.div
      animate={
        isHappy
          ? { y: [0, -10, 0, -4, 0], scale: [1, 1.14, 0.96, 1.06, 1], rotate: [0, -5, 5, 0] }
          : isListening
            ? { rotate: [-6, -4, -6], y: [0, -3, 0] }
            : isThinking
              ? { y: [0, -4, 0], scale: [1, 1.04, 1] }
              : { y: [0, -4, 0] }
      }
      transition={
        isHappy
          ? { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
          : {
              duration: isThinking ? 1.4 : isListening ? 1.6 : 2.8,
              repeat: Infinity,
              ease: "easeInOut",
            }
      }
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
        aria-hidden="true"
        className="overflow-visible"
      >
        <defs>
          <radialGradient id="genieBodyGrad" cx="40%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </radialGradient>
          <linearGradient id="genieTailGrad" x1="32" y1="38" x2="32" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.3" />
          </linearGradient>
        </defs>

        {/* Swirling spirit tail */}
        <path
          d="M20 40 C19 49, 25 55, 32 59 C30 53, 38 51, 41 44 C43 40, 44 38, 44 38 Z"
          fill="url(#genieTailGrad)"
        />

        {/* Genie head & shoulders silhouette */}
        <ellipse cx="32" cy="30" rx="16" ry="15" fill="url(#genieBodyGrad)" />

        {/* Subtle luminous top highlight */}
        <ellipse
          cx="27"
          cy="22"
          rx="6"
          ry="3.2"
          transform="rotate(-22 27 22)"
          fill="#DBEAFE"
          fillOpacity="0.45"
        />

        {/* Topknot / genie tuft */}
        <path
          d="M29 16 C28 10, 34 6, 38 8 C35 10, 35 13, 35 16 Z"
          fill="#C084FC"
        />

        {/* Gold headband accent */}
        <path
          d="M17.5 23.5 Q32 19 46.5 23.5"
          stroke="#FDE68A"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="32" cy="21" r="2.2" fill="#FEF08A" />

        {/* Eyes */}
        {isHappy ? (
          <g stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" fill="none">
            <path d="M23 31 Q26 26.5 29 31" />
            <path d="M35 31 Q38 26.5 41 31" />
          </g>
        ) : (
          <motion.g
            animate={{ scaleY: [1, 1, 0.12, 1, 1] }}
            transition={{
              duration: isListening ? 4.2 : 3.6,
              times: [0, 0.88, 0.93, 0.97, 1],
              repeat: Infinity,
              ease: "easeInOut",
            }}
            style={{ transformOrigin: "32px 30px" }}
          >
            <ellipse
              cx="26"
              cy="30"
              rx={isListening ? "3" : "2.6"}
              ry={isListening ? "3.4" : "3"}
              fill="#FFFFFF"
            />
            <ellipse
              cx="38"
              cy="30"
              rx={isListening ? "3" : "2.6"}
              ry={isListening ? "3.4" : "3"}
              fill="#FFFFFF"
            />
            <circle cx="26.5" cy="30.2" r="1.3" fill="#0F172A" />
            <circle cx="38.5" cy="30.2" r="1.3" fill="#0F172A" />
            {/* Eye sparkle */}
            <circle cx="25.6" cy="29.1" r="0.6" fill="#FFFFFF" />
            <circle cx="37.6" cy="29.1" r="0.6" fill="#FFFFFF" />
          </motion.g>
        )}

        {/* Friendly smile */}
        <path
          d={
            isHappy
              ? "M25.5 36 Q32 42 38.5 36"
              : isThinking
                ? "M28.5 37.5 Q32 36 35.5 37.5"
                : "M27 36.5 Q32 40 37 36.5"
          }
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />

        {/* Rosy lavender cheeks when happy */}
        {isHappy && (
          <>
            <ellipse cx="21" cy="34.5" rx="2.6" ry="1.4" fill="#E879F9" fillOpacity="0.6" />
            <ellipse cx="43" cy="34.5" rx="2.6" ry="1.4" fill="#E879F9" fillOpacity="0.6" />
          </>
        )}
      </svg>
    </motion.div>
  );
}
