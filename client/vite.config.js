import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev: forward room WebSockets to `wrangler dev` so the client can use same-origin URLs.
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } },
  },
});
