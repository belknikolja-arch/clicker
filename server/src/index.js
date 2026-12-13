/**
 * Печенько-кликер — серверная часть.
 * Игра полностью работает в браузере (прогресс — в localStorage),
 * сервер лишь отдаёт статические файлы собранного клиента и health-check.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
const clientDist = path.join(__dirname, '../../client/dist');
const indexHtml = path.join(clientDist, 'index.html');
const hasBuild = fs.existsSync(indexHtml);

if (!hasBuild) {
  console.warn('⚠️  client/dist не найден — сначала выполните: npm run build');
}

// Базовые заголовки безопасности
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, game: 'cookie-clicker' }));

// Неизвестные /api/* — честный 404, а не index.html от SPA-fallback
app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

app.use(express.static(clientDist, {
  setHeaders(res, filePath) {
    if (filePath === indexHtml) {
      // index.html всегда свежий, хешированные ассеты Vite — навсегда
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
  },
}));

// SPA-fallback (синтаксис Express 4; при переходе на Express 5 заменить на '/*splat')
app.get('*', (_req, res) => {
  if (!hasBuild) return res.status(503).send('Клиент не собран. Выполните: npm run build');
  res.sendFile(indexHtml);
});

app.listen(PORT, HOST, () => {
  console.log(`✅ Печенько-кликер запущен: http://localhost:${PORT}`);
});
