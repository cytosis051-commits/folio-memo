import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages (サブパス公開) と Vercel (ルート公開) の両方でそのまま動作するよう相対パスを指定
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
});
