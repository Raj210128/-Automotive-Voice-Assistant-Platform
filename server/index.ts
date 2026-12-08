import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { InventoryStore } from './inventory.js';
import { LatencyTracker } from './metrics.js';
import { VoiceGateway } from './voiceGateway.js';
import { SalesAgent } from './agent.js';
import { createInitialUIState, executeToolCall } from './tools.js';

async function bootstrap() {
  const app = express();
  const port = Number(process.env.PORT || 3001);
  const rawCors = process.env.CORS_ORIGIN || '*';
  const allowedOrigins =
    rawCors === '*'
      ? true
      : rawCors
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  app.set('trust proxy', 1);
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
    max: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 60),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });
  app.use('/api', limiter);

  const store = new InventoryStore();
  let vehicleCount = 0;
  try {
    vehicleCount = await store.load();
    console.log(`Loaded ${vehicleCount} vehicles into InventoryStore.`);
  } catch (err) {
    console.warn(
      'Warning: data/vehicles.json could not be loaded yet. Run `npm run generate:inventory`.',
      err instanceof Error ? err.message : err
    );
  }

  const latencyTracker = new LatencyTracker();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      vehiclesLoaded: store.all().length,
      mistralConfigured: Boolean(process.env.MISTRAL_API_KEY),
      latencySummary: latencyTracker.summary(),
    });
  });

  app.get('/api/vehicles', (_req, res) => {
    res.json({ vehicles: store.all() });
  });

  // Strict Wikimedia Commons thumbnail proxy/cache to prevent slow lazy loads or 429 stalls in browser
  const imageCache = new Map<string, { contentType: string; buf: Buffer }>();
  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send('Invalid URL');
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'upload.wikimedia.org') {
      res.status(403).send('Host not allowed');
      return;
    }

    const cached = imageCache.get(rawUrl);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.buf);
      return;
    }

    try {
      const upstream = await fetch(rawUrl, {
        headers: { 'User-Agent': 'AutoConsultUK-PoC/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Upstream error');
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Unsupported media type');
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (imageCache.size >= 80) {
        const firstKey = imageCache.keys().next().value;
        if (firstKey) imageCache.delete(firstKey);
      }
      imageCache.set(rawUrl, { contentType, buf });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).send('Image fetch failed');
    }
  });

  app.get('/api/attributions', async (_req, res) => {
    try {
      const raw = await fs.readFile(
        path.resolve(process.cwd(), 'data', 'attributions.json'),
        'utf8'
      );
      res.json({ attributions: JSON.parse(raw) });
    } catch {
      res.json({ attributions: [] });
    }
  });

  app.get('/api/metrics', (_req, res) => {
    res.json({
      summary: latencyTracker.summary(),
      recent: latencyTracker.getAll().slice(-50),
    });
  });

  // Stateless text-mode REST endpoint (useful for curl/integration tests)
  const textSessions = new Map<string, { agent: SalesAgent; uiState: ReturnType<typeof createInitialUIState> }>();

  app.post('/api/chat', async (req, res) => {
    const apiKey = process.env.MISTRAL_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: 'MISTRAL_API_KEY is not configured' });
      return;
    }
    const { sessionId = 'default', text, uiState: clientUiState } = req.body as {
      sessionId?: string;
      text?: string;
      uiState?: ReturnType<typeof createInitialUIState>;
    };
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Missing text field' });
      return;
    }

    let session = textSessions.get(sessionId);
    if (!session) {
      session = {
        agent: new SalesAgent(apiKey, store),
        uiState: createInitialUIState(store),
      };
      textSessions.set(sessionId, session);
    }
    if (clientUiState) {
      session.uiState = clientUiState;
    }

    try {
      const result = await session.agent.runTurn(text, session.uiState, 'text');
      session.uiState = result.uiState;
      res.json({
        reply: result.assistantText,
        uiState: session.uiState,
        toolNamesCalled: result.toolNamesCalled,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chat error',
      });
    }
  });

  // Direct deterministic tool endpoint for automated testing without LLM
  app.post('/api/tool', (req, res) => {
    const { name, args, uiState } = req.body as {
      name: string;
      args: unknown;
      uiState?: ReturnType<typeof createInitialUIState>;
    };
    const baseState = uiState ?? createInitialUIState(store);
    const out = executeToolCall(name, args, baseState, store, 'text');
    res.json(out);
  });

  // Serve built Vite SPA in production
  const clientDist = path.resolve(process.cwd(), 'client', 'dist');
  try {
    await fs.access(clientDist);
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } catch {
    // Dev mode: Vite runs separately on :5173
  }

  const server = http.createServer(app);
  const gateway = new VoiceGateway(store, latencyTracker);

  server.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/ws/voice')) {
      gateway.handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  server.listen(port, () => {
    console.log(`AutoConsult UK server listening on http://localhost:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
