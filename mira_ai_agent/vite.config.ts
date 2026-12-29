import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  envDir: '..',
  plugins: [react()],
  server: {
    proxy: {
      // Proxy Cloudflare Workers AI calls to avoid browser CORS preflight 405 errors.
      // Manage tokens at https://dash.cloudflare.com/profile/api-tokens
      '/api/cloudflare-ai': {
        target: 'https://api.cloudflare.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/cloudflare-ai/, '/client/v4'),
      },
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
