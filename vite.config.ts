import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createApi } from './server/api.ts';

/** Geliştirme sunucusunda da tarama motoru çalışsın. */
const scanApi: Plugin = {
  name: 'bugcade-api',
  apply: 'serve',
  configureServer(server) {
    const api = createApi({ dir: '.bugcade' });
    server.middlewares.use((req, res, next) => {
      api(req, res).then((done) => done || next(), next);
    });
  },
};

// Derleme tek bir index.html üretir: çift tıklayınca sunucu olmadan açılır.
export default defineConfig({
  base: './',
  plugins: [react(), scanApi, viteSingleFile()],
  build: { chunkSizeWarningLimit: 3000 },
});
