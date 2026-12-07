import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Dev: forward Socket.io to the Node signaling server so the client can use same-origin io().
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true } },
  },
});
