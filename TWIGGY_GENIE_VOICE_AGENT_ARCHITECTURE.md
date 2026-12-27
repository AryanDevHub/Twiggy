# TWIGGY GENIE — VOICE AGENT ARCHITECTURE

**Date:** 2026-12-27  
**Project:** `f:\Code Diary\Project\twiggy-genie`  

---

## 1. Architecture Overview

Twiggy Genie's voice operating system connects browser Web Speech API (`SpeechRecognition` + `speechSynthesis`) with Gemini 2.5 Flash tool calling (`/api/chat`) and a real-time client UI control bus (`twiggy:voice-control`).

```text
Microphone / Text Input
  → Web Speech API (SpeechRecognition, Push-to-Talk default, optional Continuous ON)
  → GenieCoPilot State Machine (Listening → Processing → Executing → Confirmation → Speaking)
  → POST /api/chat (Server-side Auth + Partner Scope Resolution)
  → Typed Tool Registry (Navigation, Partner Ops, Analytics, 8 Customer/MCP Tools)
  → uiAction Payload → Next.js Router + CustomEvent("twiggy:voice-control")
  → Real-time UI Sync (Tabs, Filters, Analytics Periods, CSV Export, Cart, Orders)
  → Web Speech Synthesis (Mute/Unmute & Interruption Safe)
```

## 2. Semantic Navigation & Action Safety

* **Semantic Navigation Registry ([`src/lib/voice-control.ts`](src/lib/voice-control.ts)):** Maps 14+ natural targets across customer routes (`/`, `/grocery`, `/checkout`, `/profile`, `cart`, `customer_orders`) and partner dashboard tabs (`partner_overview`..`partner_settings`). Customer sessions cannot resolve partner-only routes.
* **Three-Tier Safety Classification (`classifyVoiceActionSafety`):**
  * **Category A (Read-Only):** `navigate_app`, `get_partner_analytics`, `get_partner_orders`, `search_restaurants`, `get_menu`, `view_cart`, `track_order` — execute directly when authorized.
  * **Category B (Reversible):** `control_analytics_view`, `apply_customer_filters`, `add_to_cart`, `partner_toggle_dish_availability` — execute directly with UI feedback.
  * **Category C (Consequential):** `partner_order_action`, `place_order`, `cancel_order`, `place_grocery_order` — enforce explicit confirmation (`confirmed: true` or SHA-256 `confirmation_id`) and return `CONFIRMATION_REQUIRED` otherwise.

## 3. Browser Support & Limitations

* `SpeechRecognition` / `webkitSpeechRecognition` is supported primarily in Chromium-based desktop/Android browsers; unsupported browsers (e.g. Firefox or restricted iOS WebViews) automatically fall back to quick voice command presets and text chat input.
* Continuous mode is **opt-in** (defaults to Push-to-Talk) and speaking is automatically cancelled if the user interrupts or mutes audio.
