import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // En développement, l'API et le flux SSE sont servis par Express sur le port 3000.
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
      '/healthz': 'http://localhost:3000',
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});
