import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Express serves the build as static files at /os/.
export default defineConfig({
  base: '/os/',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../src/public/os', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:3000' } }
});
