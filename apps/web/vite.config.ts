import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const APP_PORTS: Record<string, number> = {
  system: 3000,
  customer: 3001,
  restaurant: 3002,
  shipper: 3003,
};

const appKind = process.env.VITE_APP_KIND ?? 'system';
const port = Number(process.env.VITE_PORT ?? APP_PORTS[appKind] ?? APP_PORTS.system);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port,
    strictPort: true,
  },
  preview: {
    port,
    strictPort: true,
  },
});
