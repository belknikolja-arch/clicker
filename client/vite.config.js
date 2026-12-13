import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Для деплоя под подпуть (GitHub Pages: /clicker/) CI передаёт --base=/clicker/,
  // локально тот же эффект даёт VITE_BASE=/clicker/ npm run build
  base: process.env.VITE_BASE || '/',
  server: {
    host: true,        // слушать 0.0.0.0 — доступ из локальной сети/превью
    port: 5173,
    strictPort: true,
  },
});
