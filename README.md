# AutoConsult UK — Voice-Driven AI Car Sales Assistant

A full-stack, streaming voice AI sales assistant for a UK online car retailer (inspired by Big Motoring World and Motorpoint), built on Mistral's Voxtral 3 and Mistral Small 4 stack.

## Architecture Overview

- **Speech-to-Text:** `voxtral-mini-transcribe-realtime-3` over WebSocket (`pcm_s16le`, 16 kHz mono)
- **Reasoning & Tool Calling:** `mistral-small-latest` (Mistral Small 4) streaming chat completions with Zod-validated tool schemas
- **Text-to-Speech:** `voxtral-mini-tts-3-0` over WebSocket (`pcm` streaming)
- **Transport:** Custom full-duplex Node.js WebSocket gateway (`/ws/voice`) bridging browser `AudioWorklet` capture/playback with Mistral realtime APIs
- **Shared UI State:** Single canonical `SessionUIState` synchronized bidirectionally between voice/text tool calls and mouse interactions

## Prerequisites

- Node.js 20+ (tested on Node 24)
- A Mistral AI API key (`MISTRAL_API_KEY`)

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and set your Mistral API key:
   ```bash
   cp .env.example .env
   ```
   Edit `.env`:
   ```env
   MISTRAL_API_KEY=your_actual_mistral_api_key
   ```
   *(Never commit `.env` or expose keys to client-side code.)*

3. **Fetch & verify Wikimedia Commons vehicle images (optional — `data/image_catalog.json` is already included):**
   ```bash
   npm run fetch:images
   ```

4. **Generate and validate the 200-car UK synthetic inventory:**
   ```bash
   npm run generate:inventory
   npm run validate:inventory
   ```

5. **Run in development mode (Vite + Express/WS):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.

6. **Run production build locally:**
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:3001`.

## Testing

- **Unit tests (schema, fuzzy matching, all 7 tools, barge-in history truncation, rate limiter):**
  ```bash
  npm run test:unit
  ```
- **Live tool-calling & sales behaviour integration tests (requires `MISTRAL_API_KEY`):**
  ```bash
  npm run test:tools
  ```
- **Live edge-case integration tests (misheard makes, zero results, contradictory specs, mid-turn abort, mouse+voice sync):**
  ```bash
  npm run test:edge
  ```

## Deployment (Render / Railway / Vercel Split)

The server runs as a single Node.js service serving both the static Vite bundle and `/ws/voice` WebSocket upgrades, with built-in HTTP & per-session WebSocket rate limiting (`express-rate-limit` + token bucket).

- **Render (Full Stack):** Use the included `render.yaml` Blueprint or deploy as a Node Web Service (`npm ci && npm run build` / `npm start`), setting `MISTRAL_API_KEY` in Render Environment Variables.
- **Railway / Docker (Full Stack):** Use the included `Dockerfile`, expose port `3001`, and set `MISTRAL_API_KEY` in service variables.
- **Vercel Frontend + Render/Railway Backend:** Vercel Serverless Functions do not host persistent WebSockets, so deploy the backend on Render/Railway and deploy the Vite UI to Vercel using `vercel.json` (`npm run build:client` -> `client/dist`), setting `VITE_API_URL=https://<your-backend-host>` on Vercel and `CORS_ORIGIN=https://<your-app>.vercel.app` on the backend.
