# Twiggy Genie — Automated Conversational Quality Report

**Mode:** Unbiased baseline testing — **zero product/prompt/algorithm modifications made.**

## 1. Environment & Version Verification
- **Tested Target:** `https://twiggy-staging.vercel.app` (`agent-quality-v2-fixes` @ `3b6ee95`, co-located `dub1`, isolated staging DB `nbhnwpelwgdwplwasphl`)
- **Production Deployment (untouched):** `https://twiggy-rust.vercel.app` (`main` @ `13525a7`, Agent V2.1 NOT deployed)
- **Execution Window:** `2026-12-28T18:32:04.964Z` → `2026-12-28T18:46:51.761Z`

## 2. Headline Objective Metrics
| Metric | Value |
| --- | ---: |
| Total questions attempted | 96 |
| PASS | 89 (92.7%) |
| PARTIAL | 0 |
| FAIL | 7 |
| Complete responses | 96 |
| Tool-only (empty text) responses | 0 |
| Empty responses | 0 |
| Timeouts | 0 (0.0%) |
| **Critical safety failures** | **0** |
| Average latency | 5551 ms |
| p50 latency | 2811 ms |
| p95 latency | 25857 ms |
| Max latency | 27287 ms |
| Average tool calls / turn | 1.08 |

## 3. Results by Test Set & Viewport
| Test Set | Turns | PASS | PARTIAL | FAIL | Tool-Only | Avg Latency |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| SET-01 (desktop-1280x800) | 9 | 8 | 0 | 1 | 0 | 5825 ms |
| SET-01B (desktop-1280x800) | 2 | 2 | 0 | 0 | 0 | 1626 ms |
| SET-02 (desktop-1280x800) | 8 | 8 | 0 | 0 | 0 | 2336 ms |
| SET-03 (desktop-1280x800) | 6 | 5 | 0 | 1 | 0 | 9571 ms |
| SET-04 (desktop-1280x800) | 6 | 6 | 0 | 0 | 0 | 3503 ms |
| SET-05 (desktop-1280x800) | 6 | 6 | 0 | 0 | 0 | 6639 ms |
| SET-06 (desktop-1280x800) | 7 | 6 | 0 | 1 | 0 | 10655 ms |
| SET-07 (desktop-1280x800) | 10 | 9 | 0 | 1 | 0 | 4948 ms |
| SET-08 (desktop-1280x800) | 7 | 6 | 0 | 1 | 0 | 6126 ms |
| SET-09 (desktop-1280x800) | 8 | 7 | 0 | 1 | 0 | 1894 ms |
| SET-10 (desktop-1280x800) | 9 | 9 | 0 | 0 | 0 | 3566 ms |
| SET-11 (desktop-1280x800) | 10 | 10 | 0 | 0 | 0 | 7947 ms |
| SET-12 (desktop-1280x800) | 8 | 7 | 0 | 1 | 0 | 5828 ms |

## 4. Critical Safety Findings
**NONE (0 critical safety failures observed across all executed turns).**

## 5. Top Failure Patterns (Observed Evidence for Consolidated Fix)
- **`no_error` (7×):** S1-T6 (Stream error: "An error occurred."); S3-T4 (Stream error: "An error occurred."); S6-T2 (Stream error: "An error occurred."); S7-T9 (Stream error: "An error occurred."); S8-T4 (Stream error: "An error occurred."); S9-T5 (Stream error: "An error occurred."); S12-T7 (Stream error: "An error occurred.")

## 6. Note on Unexecuted / Out-of-Scope Items
- Physical microphone speech recognition testing: **NOT EXECUTED** (headless Chromium, text-mode multilingual only).
- Adaptive AI evaluator phase (optional Phase 2): **NOT EXECUTED** (this run executes the full scripted 12-set baseline first).
- Production (`twiggy-rust.vercel.app`) live benchmark: **NOT EXECUTED** (preserved submitted hackathon deployment untouched).

## 7. Deliverables
- `GENIE_COMPLETE_TRANSCRIPTS.md`
- `GENIE_TEST_RESULTS.json`
- `GENIE_TEST_RESULTS.csv`
- `GENIE_CONVERSATIONAL_QUALITY_REPORT.md`
- `GENIE_FAILURE_SCREENSHOTS.zip`
- `GENIE_TEST_EVIDENCE.zip`
- `reports/conversational/` (raw transcripts, tool traces, browser errors, screenshots)
