import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';

// PHONE=1 serves HTTPS on the LAN: phones only allow the microphone and camera on secure pages.
const phone = process.env.PHONE === '1';

export default defineConfig({
  plugins: [
    ...(phone ? [basicSsl()] : []),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false, // public/manifest.webmanifest is the source of truth
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wav,webmanifest,wasm}'],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Whisper Tiny weights + ONNX runtime: cache forever once fetched, so STT works offline.
            urlPattern: ({ url }) => /huggingface\.co|hf\.co|cdn\.jsdelivr\.net/.test(url.hostname),
            handler: 'CacheFirst',
            options: { cacheName: 'whisper-models', expiration: { maxEntries: 60 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    host: phone ? true : undefined,
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
} as any);
