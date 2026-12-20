import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BASE64_LENGTH = 11 * 1024 * 1024; // ~8 MB binary

interface ParsedRow {
  rawPos: number;
  finishPos: number;
  driverName: string;
  teamName: string;
  gridPos: number;
  computedStartPos: number;
  timeGap: string;
  penaltySec: number;
  gridDropNext: number;
  dnf: boolean;
  dsq: boolean;
  fastestLap: boolean;
  note: string;
}

interface AnalyzeResponse {
  detectedType: 'race' | 'qualifying' | 'mixed';
  trackHint: string;
  summary: string;
  rows: ParsedRow[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function computeAdjustedGrid(rows: ParsedRow[], detectedType: 'race' | 'qualifying' | 'mixed'): ParsedRow[] {
  if (detectedType === 'qualifying') {
    // Shift drivers by their gridDropNext penalty, keeping unpenalized order stable
    const ranked = rows
      .map((r, idx) => ({
        row: r,
        target: r.dsq ? 999 + idx : r.rawPos + r.gridDropNext,
        tie: r.gridDropNext > 0 ? 1 : 0,
        orig: r.rawPos || idx + 1,
      }))
      .sort((a, b) => {
        if (a.target !== b.target) return a.target - b.target;
        if (a.tie !== b.tie) return a.tie - b.tie;
        return a.orig - b.orig;
      });

    return ranked.map((entry, idx) => ({
      ...entry.row,
      gridPos: idx + 1,
      computedStartPos: idx + 1,
    }));
  }

  return rows.map((r) => ({
    ...r,
    computedStartPos: Math.max(1, (r.gridPos > 0 ? r.gridPos : r.finishPos) + r.gridDropNext),
  }));
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/analyze-race-image', async (req, res) => {
    try {
      const body = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        mode?: unknown;
        knownDrivers?: unknown;
      };

      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const mode =
        body.mode === 'race' || body.mode === 'qualifying' || body.mode === 'auto'
          ? body.mode
          : 'auto';

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Nicht unterstütztes Bildformat. Bitte PNG, JPG oder WebP verwenden.' });
        return;
      }

      if (!imageBase64 || imageBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({ error: 'Bild fehlt oder ist zu groß (maximal ca. 8 MB).' });
        return;
      }

      if (!/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
        res.status(400).json({ error: 'Ungültige Bilddaten.' });
        return;
      }

      const knownDrivers = Array.isArray(body.knownDrivers)
        ? body.knownDrivers
            .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
            .map((n) => n.trim().slice(0, 60))
            .slice(0, 60)
        : [];

      const ai = getGeminiClient();

      const promptParts = [
        'Analysiere diesen Screenshot aus einem F1-Sim-Racing-Spiel oder einer Renntabelle.',
        `Erkennungsmodus: ${mode === 'auto' ? 'Automatisch erkennen (Rennergebnis oder Qualifying)' : mode === 'race' ? 'Rennergebnis' : 'Qualifying / Startaufstellung'}.`,
        'Extrahiere für jeden sichtbaren Fahrer:',
        '- rawPos: Position auf dem Bild (1..22)',
        '- finishPos: finale Position (bei Rennen inkl. bereits angewendeter Zeitstrafen, sonst gleich rawPos)',
        '- driverName: exakter Fahrername / Gamertag',
        '- teamName: Teamname falls erkennbar, sonst leer',
        '- gridPos: Startposition (falls im Screenshot sichtbar z.B. Spalte Grid / Startplatz / Positionsgewinn berechnen, sonst 0)',
        '- timeGap: Zeitabstand oder Rundenzeit (z.B. "LEADER", "+4.231s", "1:14.882", "DNF", "DSQ")',
        '- penaltySec: Zeitstrafe in Sekunden (z.B. 3, 5, 10; 0 wenn keine)',
        '- gridDropNext: Grid-Strafe in Plätzen falls erwähnt (z.B. +3 oder +5; sonst 0)',
        '- dnf: true wenn DNF / Ausgeschieden / Nicht klassifiziert',
        '- dsq: true wenn DSQ / Disqualifiziert',
        '- fastestLap: true wenn schnellste Runde markiert',
        '- note: kurzer deutscher Hinweis zu Strafen oder Auffälligkeiten',
        knownDrivers.length > 0
          ? `Bekannte Ligafahrer (hilft bei OCR-Schreibweisen): ${knownDrivers.join(', ')}.`
          : '',
      ].filter(Boolean);

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'Du bist ein präziser Motorsport-Datenanalyst für F1-Sim-Racing-Screenshots. Lies Tabellen, Platzierungen, Zeiten, Zeitstrafen (+3s/+5s/+10s), Grid-Strafen, DNF, DSQ und schnellste Runden exakt aus. Erfinde keine Fahrer, die nicht auf dem Bild stehen.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: promptParts.join('\n'),
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedType: { type: 'string', enum: ['race', 'qualifying', 'mixed'] },
              trackHint: { type: 'string' },
              summary: { type: 'string' },
              rows: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    rawPos: { type: 'integer' },
                    finishPos: { type: 'integer' },
                    driverName: { type: 'string' },
                    teamName: { type: 'string' },
                    gridPos: { type: 'integer' },
                    timeGap: { type: 'string' },
                    penaltySec: { type: 'integer' },
                    gridDropNext: { type: 'integer' },
                    dnf: { type: 'boolean' },
                    dsq: { type: 'boolean' },
                    fastestLap: { type: 'boolean' },
                    note: { type: 'string' },
                  },
                  required: [
                    'rawPos',
                    'finishPos',
                    'driverName',
                    'teamName',
                    'gridPos',
                    'timeGap',
                    'penaltySec',
                    'gridDropNext',
                    'dnf',
                    'dsq',
                    'fastestLap',
                    'note',
                  ],
                },
              },
            },
            required: ['detectedType', 'trackHint', 'summary', 'rows'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Die Bildanalyse hat keine verwertbaren Daten zurückgegeben.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        detectedType?: string;
        trackHint?: string;
        summary?: string;
        rows?: Array<Record<string, unknown>>;
      };

      const detectedType: 'race' | 'qualifying' | 'mixed' =
        parsed.detectedType === 'qualifying'
          ? 'qualifying'
          : parsed.detectedType === 'mixed'
            ? 'mixed'
            : 'race';

      const sanitizedRows: ParsedRow[] = (Array.isArray(parsed.rows) ? parsed.rows : [])
        .slice(0, 30)
        .map((r, idx) => {
          const rawPos = sanitizeNumber(r.rawPos, idx + 1, 1, 30);
          const finishPos = sanitizeNumber(r.finishPos, rawPos, 1, 30);
          const gridPos = sanitizeNumber(r.gridPos, 0, 0, 30);
          const penaltySec = sanitizeNumber(r.penaltySec, 0, 0, 120);
          const gridDropNext = sanitizeNumber(r.gridDropNext, 0, 0, 30);
          return {
            rawPos,
            finishPos,
            driverName: typeof r.driverName === 'string' ? r.driverName.trim().slice(0, 80) : `Fahrer ${idx + 1}`,
            teamName: typeof r.teamName === 'string' ? r.teamName.trim().slice(0, 80) : '',
            gridPos,
            computedStartPos: gridPos > 0 ? gridPos : finishPos,
            timeGap: typeof r.timeGap === 'string' ? r.timeGap.trim().slice(0, 32) : '',
            penaltySec,
            gridDropNext,
            dnf: Boolean(r.dnf),
            dsq: Boolean(r.dsq),
            fastestLap: Boolean(r.fastestLap),
            note: typeof r.note === 'string' ? r.note.trim().slice(0, 120) : '',
          };
        })
        .filter((r) => r.driverName.length > 0);

      const finalRows = computeAdjustedGrid(sanitizedRows, detectedType);

      const response: AnalyzeResponse = {
        detectedType,
        trackHint: typeof parsed.trackHint === 'string' ? parsed.trackHint.trim().slice(0, 80) : '',
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 260)
            : `${finalRows.length} Fahrer erkannt.`,
        rows: finalRows,
      };

      res.json(response);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Die automatische Bilderkennung ist derzeit nicht konfiguriert (API-Schlüssel fehlt in Settings > Secrets).',
        });
        return;
      }
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Anfragelimit der Bilderkennung erreicht. Bitte kurz warten oder Tarif prüfen.',
        });
        return;
      }
      if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Der API-Schlüssel für die Bilderkennung konnte nicht verifiziert werden. Bitte in Settings > Secrets prüfen.',
        });
        return;
      }
      console.error('Error analyzing race screenshot:', msg);
      res.status(500).json({ error: 'Screenshot konnte nicht ausgewertet werden. Bitte prüfe Bildqualität und versuche es erneut.' });
    }
  });

  return app;
}

const SELF_UNREGISTER_SW = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('workbox-')).map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((c) => c.navigate(c.url)))
  );
});
`;

async function startServer() {
  const app = createApp();

  app.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  if (!isProduction) {
    // Automatically clean up any previously installed dev-sw.js from browsers
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(SELF_UNREGISTER_SW);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (
              base === 'index.html' ||
              base === 'sw.js' ||
              base === 'registerSW.js' ||
              base === 'manifest.webmanifest'
            ) {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
          },
        })
      );
      app.get('*', (req, res) => {
        // Never return HTML for missing static assets (prevents MIME-type crashes on old chunks)
        if (/\.[a-z0-9]{1,8}$/i.test(req.path)) {
          res.status(404).end();
          return;
        }
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Racehub server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
