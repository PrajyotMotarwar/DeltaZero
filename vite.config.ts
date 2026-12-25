import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  optimizeDeps: { exclude: ['maplibre-gl'] },
  plugins: [react(), tailwindcss()],
  server: {
    watch: { ignored: ['**/.audit/**','**/backend/**','**/data/**','**/F1/**','**/.gstack/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**','**/.audit/**','**/backend/**','**/data/processed/**','**/F1/**','**/*.db','**/*.zip'] },
    proxy: {
      '/api/v1': {
        target: process.env.BACKEND_URL || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
