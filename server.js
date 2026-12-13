import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { GoogleGenAI } from '@google/genai';

const app = express();
app.set('trust proxy', 1); // Render sitzt hinter einem Proxy

const ai = new GoogleGenAI();

const KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
if (!KEY) console.error('⚠️ GEMINI_API_KEY fehlt! In Render unter Environment eintragen.');

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

// Erlaubte Absender: CodePen (inkl. Unterseiten) + optional eigene Adressen
// über die Render-Variable ALLOWED_ORIGINS (kommagetrennt).
const CODEPEN = /^https:\/\/([\w-]+\.)*(codepen\.io|cdpn\.io)$/;
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, cb) => cb(null, !origin || CODEPEN.test(origin) || EXTRA_ORIGINS.includes(origin)),
  methods: ['GET', 'POST']
}));

// Bestehende Route (unverändert, mit kleinem Body-Limit)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'Zu viele Anfragen. Bitte warte kurz.' }
});

app.post('/api/chat', limiter, express.json({ limit: '10kb' }), async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt || typeof prompt !== 'string' || prompt.length > 1000) {
      return res.status(400).json({ error: 'Ungültige Anfrage.' });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    res.json({ reply: response.text });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Serverfehler' });
  }
});

// ==================== Gemini-Proxy für die CyberChat-App ====================
// Die App ruft dieselben Pfade auf wie die Google-API, nur ohne Key.
const geminiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 429, message: 'Zu viele Anfragen, bitte kurz warten.' } }
});

const gemini = (method, url, body) =>
  fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: body ? JSON.stringify(body) : undefined
  });

// Gesundheits-Check (zum Aufwecken des Servers)
app.get('/', (req, res) => res.send('ok'));

// Modellliste
app.get('/v1beta/models', geminiLimiter, async (req, res) => {
  try {
    const r = await gemini('GET', `${BASE}/models?pageSize=200`);
    res.status(r.status).json(await r.json());
  } catch (e) {
    console.error('Gemini-Fehler (models):', e.message);
    res.status(502).json({ error: { code: 502, message: 'Gemini nicht erreichbar.' } });
  }
});

// z.B. /v1beta/models/gemini-2.0-flash:generateContent
app.post('/v1beta/models/:model', geminiLimiter, express.json({ limit: '20mb' }), async (req, res) => {
  if (!/^[\w.\-]+:generateContent$/.test(req.params.model)) {
    return res.status(400).json({ error: { code: 400, message: 'Nur generateContent ist erlaubt.' } });
  }
  try {
    const r = await gemini('POST', `${BASE}/models/${req.params.model}`, req.body);
    res.status(r.status).json(await r.json());
  } catch (e) {
    console.error('Gemini-Fehler (generateContent):', e.message);
    res.status(502).json({ error: { code: 502, message: 'Gemini nicht erreichbar.' } });
  }
});

app.listen(process.env.PORT || 3000, () => {
  console.log('Server läuft');
});
