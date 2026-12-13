import { defineConfig } from 'vite';

// Dev server listens on localhost by default. To try it on a phone, pass your LAN or VPN address:
// `npm run dev -- --host 192.168.1.20`. Never use a bare `--host`: it binds every interface.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 21300, strictPort: true },
  preview: { host: '127.0.0.1', port: 21301, strictPort: true },
  // three.js alone is about 550 KB minified (about 140 KB gzipped), which is within our budget.
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
});
