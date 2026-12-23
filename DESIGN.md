# Twiggy Genie — Culinary-Obsidian Studio Design System (`DESIGN.md`)

A warm, tactile, architectural dark UI inspired by fine-dining open kitchens, cast-iron hearths, and precision telemetry consoles.

---

## 1. Strict Anti-Slop Rules (BANNED)

- **NO** purple, violet, or indigo gradients or generic neon blobs.
- **NO** cookie-cutter centered hero with 3 identical icon cards underneath.
- **NO** emoji badges inside headings, buttons, or feature titles (use crisp `1.75px` stroke Lucide icons and semantic status pills).
- **NO** heavy drop-shadows, muddy borders, or nested card-inside-card clutter.
- **NO** placeholder text (`"Acme Corp"`, `"John Doe"`, `"Lorem ipsum"`).

---

## 2. Four-Tier Surface & Color Architecture

Defined in `src/app/globals.css`:

| Token | Value | Usage |
| --- | --- | --- |
| `--bg-canvas` | `#0C0B0A` | Deep warm charcoal-obsidian application canvas |
| `--bg-elevated` | `#141311` | Primary workspace panels, dish cards, chat surface |
| `--bg-subtle` | `#1C1A17` | Interactive inputs, pills, hover states, nested rows |
| `--border-hairline` | `rgba(245, 240, 232, 0.09)` | `1px` architectural hairlines separating surfaces |
| `--border-strong` | `rgba(245, 240, 232, 0.16)` | Active/focused hairline borders |
| `--text-primary` | `#F5F0E8` | Warm ivory primary typography |
| `--text-secondary` | `#B2ABA0` | Muted stone secondary labels |
| `--text-tertiary` | `#7A7369` | Subtle captions, metadata, timestamps |

### Brand Accent — Burnt Saffron / Tandoori Amber
| Token | Value | Usage |
| --- | --- | --- |
| `--accent` | `#E86A24` | Primary CTAs, active indicators, voice orb core |
| `--accent-hover` | `#F47B36` | Hover state for primary actions |
| `--accent-soft` | `rgba(232, 106, 36, 0.12)` | Subtle tinted backgrounds & active pill borders |
| `--accent-ring` | `rgba(232, 106, 36, 0.35)` | Focus / hover border illumination |

### Semantic Culinary Status Tokens
| Token | Value | Usage |
| --- | --- | --- |
| `--status-veg` | `#22C55E` | Veg / Jain / Verified / Safe |
| `--status-egg` | `#F59E0B` | Eggetarian / Budget Warning / Sanitized XML |
| `--status-danger` | `#EF4444` | Non-Veg / Policy Blocked / Allergen Alert / Expired |

---

## 3. Typography & Tabular Precision

- **Sans (Headings & Body):** `Plus Jakarta Sans` (`--font-sans`), loaded via `next/font/google`.
- **Mono (Numbers & Telemetry):** `JetBrains Mono` (`--font-mono`), loaded via `next/font/google`, with `font-variant-numeric: tabular-nums` applied to:
  - All INR prices (`₹`)
  - Prep and delivery ETAs
  - Restaurant & dish ratings
  - `confirmation_id` values, countdown timers, and SHA-256 cart hashes
  - Tool latency metrics (`ms`)

---

## 4. Motion Choreography (`framer-motion`)

- **Easing:** Architectural quint-out `[0.22, 1, 0.36, 1]` for reveals; crisp spring `{ stiffness: 420, damping: 34 }` for shared-element tabs (`layoutId`) and drawers.
- **Responsiveness:** Interactive hover/tap feedback `< 150ms` (`active:scale-[0.98]`).
- **Accessibility:** Wrapped in `<MotionConfig reducedMotion="user">` so `prefers-reduced-motion` is honored globally.
- **Voice Orb States:** Distinct concentric acoustic ring animations for `idle`, `listening`, `thinking`, and `speaking` in burnt saffron and warm ivory.

---

## 5. Hairline Isometric Welcome Graphic

- Empty chat state renders a custom cursor-reactive isometric SVG cloche & kitchen-pass illustration (`src/components/HairlineWelcome.tsx`) using single-stroke warm ivory/saffron hairline geometry that gently tilts/shifts in response to pointer position.
