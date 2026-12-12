import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { GoogleGenAI } from '@google/genai';

const app = express();
const ai = new GoogleGenAI();

app.use(cors({
  origin: ['https://cdpn.io', 'https://codepen.io'],
  methods: ['POST']
}));

app.use(express.json({ limit: '10kb' }));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'Zu viele Anfragen. Bitte warte kurz.' }
});

app.post('/api/chat', limiter, async (req, res) => {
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

app.listen(process.env.PORT || 3000, () => {
  console.log('Server läuft');
});
