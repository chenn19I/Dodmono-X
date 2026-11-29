import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@doodle-dash/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
      '@dodmono/fhe': path.resolve(__dirname, '../../packages/fhe/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/three/')) return 'three';
          if (normalized.includes('/packages/fhe/')) return 'fhe';
          if (normalized.includes('/packages/shared/')) return 'shared';
          return undefined;
        },
      },
    },
  },
});
