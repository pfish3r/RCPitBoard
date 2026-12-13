import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
export default defineConfig({
  plugins: [react()],
  worker: {
    // meSpeak ships Latin-1 comments in its compiled engine.
    plugins: () => [{
      name: 'mespeak-encoding',
      enforce: 'pre',
      load(id) {
        if (id.endsWith('/mespeak/src/ESpeak.js')) return readFile(id, 'latin1');
      },
    }],
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
