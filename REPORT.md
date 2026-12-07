# Technical Report: AutoConsult UK Voice-Driven AI Sales Assistant

## 1. System Architecture & Pipeline Choice

AutoConsult UK is a full-stack, streaming voice AI showroom built as a single-service Node.js + TypeScript + React application with a custom full-duplex WebSocket voice pipeline.

### LiveKit Voice Agents SDK vs. Custom WebSocket Pipeline
We evaluated Mistral's managed LiveKit-based Voice Agents SDK (`client.audio.sessions.create` / `initSession`) against a custom backend WebSocket orchestrator:

- **Managed LiveKit SDK strengths:** Built-in WebRTC acoustic echo cancellation (AEC), UDP jitter buffering, and rapid room setup.
- **Why Custom WebSocket Pipeline was chosen:**
  1. **Exact heard-history truncation on barge-in:** Our `AudioWorklet` playback ring buffer (`pcm-playback-processor.js`) counts played samples and reports exact `playedMs` / `totalScheduledMs` on interruption, allowing `SalesAgent.truncateLastAssistantTurn()` to trim assistant history to only the words the user actually heard.
  2. **Unified voice + text + mouse state:** Voice transcripts, typed text fallback turns, and mouse UI mutations all read and write one canonical `SessionUIState` (`view`, `filters`, `displayedIds`, `selectedVehicleId`, `compareIds`, `shortlistIds`, `galleryTab`) attached dynamically to the active user turn.
  3. **End-to-end observability & rate limiting:** Our server timestamps every stage (`speech_end -> stt_final -> llm_first_token -> tts_first_audio`) and enforces HTTP + per-session token-bucket rate limits before touching `MISTRAL_API_KEY`.

### Voice & LLM Pipeline
1. **Capture & VAD (`client/src/audio/voiceClient.ts`):** `getUserMedia` requests browser `echoCancellation`, `noiseSuppression`, and `autoGainControl`. `pcm-capture-processor.js` downsamples audio to 16 kHz `pcm_s16le` 80 ms frames, calibrates an ambient noise floor, and fires `speech_end` after ~560 ms of trailing silence.
2. **STT (`server/mistralRealtimeStt.ts`):** Streams audio frames to `voxtral-mini-transcribe-realtime-3` over WebSocket (`target_streaming_delay_ms: 240`, `language: "en"`, UK car make/model `context_bias`), emitting live user transcript deltas and flushing on `speech_end`.
3. **LLM & Tool Execution (`server/agent.ts`, `server/tools.ts`):** Calls `mistral-small-latest` (Mistral Small 4) with `temperature: 0.35` and 7 Zod-validated tools (`search_vehicles`, `update_filters`, `show_vehicle`, `compare_vehicles`, `open_gallery`, `shortlist_vehicle`, `go_back`). In-memory inventory search (`server/inventory.ts`) includes phonetic/Levenshtein matching (e.g., *"Kashkai"* → *Qashqai*, *"VW"* → *Volkswagen*) and closest-alternative relaxation on zero results.
4. **Streaming TTS (`server/mistralRealtimeTts.ts`):** Opens `wss://api.mistral.ai/v1/audio/speech/realtime?model=voxtral-mini-tts-3-0` (British English preset `voice_590`, Harriet `en_GB`, `streaming_mode: "responsive"`) concurrently with the LLM stream, forwards LLM token deltas immediately via `input_text.append`, and decodes Voxtral's 24 kHz IEEE-754 `float32` PCM output to `pcm_s16le` for the browser `AudioWorklet`.

---

## 2. Barge-In, Echo Handling & Edge Cases

- **Echo mitigation:** Combines browser WebRTC AEC (`echoCancellation: true`) with playback-gated VAD: while `status === 'speaking'` (plus a 260 ms post-TTS tail guard), the RMS threshold increases (`max(0.045, noiseFloor * 4.8)`) and requires >= 240 ms of sustained speech energy before triggering `barge_in`.
- **Mid-sentence & mid-tool-call cancellation:** `barge_in` clears the client `AudioWorklet` buffer immediately, aborts the server's `AbortController` (rolling back dangling unpaired turns safely in `SalesAgent`), closes the active TTS WebSocket, and emits `transcript_truncated`.
- **Failure & edge cases:** Handles mic permission denial (`NotAllowedError` banner + text fallback), WebSocket drops (exponential-backoff reconnect), Mistral HTTP 429 / API errors, zero-result relaxation, contradictory specs (e.g. Diesel Tesla blocked by `VehicleSchema` and politely corrected by the assistant), and ambiguous references via `[Card #1]`, `[Card #2]` UI state markers.

---

## 3. Data Scope, Assumptions & Trade-Offs

- **Synthetic inventory:** Generated **200 vehicles** via a seeded script (`scripts/generate-inventory.ts`, seed `20261207`, `ministral-8b-latest` structured outputs) across 34 UK model blueprints (74 Petrol, 40 Electric, 35 Hybrid, 26 Plug-in Hybrid, 25 Diesel; GBP pricing, indicative monthly finance, UK miles, ABI insurance groups 1–50).
- **Imagery:** 39 unique images sourced from Wikimedia Commons under CC0 / CC BY / CC BY-SA / Public Domain (`scripts/fetch-images.ts`), all HTTP-HEAD verified (`2xx OK`), attributed in `data/attributions.json`, and explicitly labelled as **representative model photos**.
- **Latency vs. accuracy trade-offs:**
  - `mistral-small-latest` gives strong multi-tool accuracy and consultative reasoning, but tool-calling turns execute **two sequential API round-trips** (`user -> tool_calls`, then `tool -> spoken reply`) before TTS receives its first token.
  - A 560 ms trailing-silence VAD window keeps turn detection responsive while risking occasional splits on long mid-sentence pauses.
  - Custom WebSocket transport gives full instrumentation and heard-history control at the cost of relying on browser AEC rather than WebRTC UDP media relays.

---

## 4. Measured Results & Unverified Items

### Measured Locally (Verified After Implementation)
- **Inventory & Image Validation (`npm run validate:inventory`):** 200/200 vehicles passed `VehicleSchema`; 39/39 unique Wikimedia image URLs returned HTTP `2xx OK`.
- **Unit Suite (`npm run test:unit`):** 5/5 passed (Diesel Tesla schema rejection, phonetic/fuzzy matching, all 7 tools + `go_back` + closest alternatives, barge-in assistant history truncation, token-bucket rate limiter).
- **Live Tool & Edge-Case Integration (`npm run test:tools`, `npm run test:edge`):** All scripted multi-turn tool calls, chained multi-tool calls (`go_back` + `shortlist_vehicle`), misheard make (`"Nissan Kashkai"`), zero-result alternatives, contradictory spec (`"Diesel Tesla"`), `AbortController` mid-stream abort, and mouse+voice `"compare the second one with this"` passed.
- **Measured End-to-End Voice Latency (`tests/integration/measure-voice-latency.ts`, 5 tool-calling voice turns over `/ws/voice` from India to Mistral EU):**
  - Individual turns (`speech_end` → `tts_first_audio`): **3,918 ms, 3,996 ms, 4,193 ms, 4,212 ms, 5,267 ms**
  - **p50:** **4,193 ms** · **p95:** **5,267 ms**
  - Stage ranges observed: `STT = 888–1,325 ms`, `LLM_TTFT (2-round tool call) = 1,696–3,550 ms`, `TTS first audio = 721–1,314 ms`.
  - *Gap analysis vs. 1.5 s target:* Exceeded 1.5 s due to ~250 ms cross-continent RTT per hop plus two sequential `mistral-small-latest` calls on every tool turn. Reaching <= 1.5 s requires EU-co-located hosting, a lightweight Round-0 tool router (`ministral-3b-latest`/`ministral-8b-latest`) or pre-tool spoken acknowledgement bridge, and keeping a warm persistent TTS session across turns.
- **Measured WebSocket Barge-In (`tests/integration/test-barge-in-ws.ts`):** Server `tts_stop` + `transcript_truncated` stop latency measured at **6 ms** over localhost WebSocket, with clean subsequent-turn recovery.

### Unverified Items
- Live browser microphone / speaker acoustic echo behaviour in a noisy room across laptop speakers (code implemented, requires manual human browser test).
- Live Render/Railway cloud deployment URL and sustained multi-user load testing (deployment manifests `Dockerfile` and `render.yaml` are provided, not yet pushed to a hosted Render/Railway account).

---

## 5. Evaluation Criteria & Production Roadmap

| Metric | Target | Current Measured / Status |
|---|---|---|
| **Task Success Rate** | >= 85% | 100% on 6-turn `test:tools` and 5-case `test:edge` scripts |
| **Tool-Call Accuracy** | >= 95% | All 7 tools schema-validated; passed scripted `test:tools` & `test:edge` |
| **Factual Grounding** | 100% | Prompt-constrained to tool JSON; automated post-hoc claim checker planned for prod |
| **Latency (End-of-Speech → First Audio)** | p50 <= 1.2 s, p95 <= 1.5 s | **p50 = 4,193 ms, p95 = 5,267 ms** (measured on 5 tool turns, India→EU) |
| **Interruption Handling** | < 200 ms stop; 100% history trim | **6 ms** server WS stop + truncated prefix verified (`test-barge-in-ws.ts`) |
| **Session Cost** | <= £0.05 / 5-min session | Not metered per-session yet (estimated from Mistral token/audio usage) |

### Path to Production
1. **DMS / Inventory Sync:** Webhook/CDC sync from Dealer Management System for live stock, CAP HPI valuations, and VIN-accurate photography.
2. **Compliance Guardrails:** FCA-regulated finance calculator API, APR disclosures, and deterministic post-generation verifier checking every spoken price/mileage against tool payloads.
3. **Observability & Latency:** Co-locate backend in EU-West near Mistral endpoints, emit OpenTelemetry spans per `turnId`, add warm TTS session pooling + optional brief pre-tool acknowledgement, and run nightly automated audio-eval suites.
4. **Scale:** Redis-backed session state for horizontal WebSocket scaling behind sticky load balancers.
