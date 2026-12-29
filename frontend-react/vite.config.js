import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.VAULT_DEV_API || 'http://127.0.0.1:5000';

export default defineConfig({
  base: process.env.VAULT_BASE_PATH || '/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT) || 5173,
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../shared', import.meta.url))] },
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true }
    }
  },
  preview: {
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true }
    }
  }
});
