import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // BACKEND_URL (the Space's address, set on Vercel) reaches the website as well as VITE_ ones.
  envPrefix: ['VITE_', 'BACKEND_URL'],
  server: { port: 5173 },
});
