import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  // Load `.env` from the repository root instead of `mira_ai_agent/`.
  // See root `.env.example` for all 14 required/supported `VITE_*` variables
  // (Groq, Gemini, Cloudflare Workers AI, Cohere, and OpenRouter).
  // Note: On Vercel, add those exact `VITE_*` names in Project Settings ->
  // Environment Variables and Redeploy (variables without `VITE_` are ignored).
  envDir: '..',
  plugins: [react()],
  server: {
    proxy: {
      // Proxy Cloudflare Workers AI calls to avoid browser CORS preflight 405 errors.
      // Requires VITE_CLOUDFLARE_ACCOUNT_ID + VITE_CLOUDFLARE_API_TOKEN (and optional
      // *_SECONDARY pair) plus VITE_CLOUDFLARE_MODEL in root `.env`.
      // Manage tokens: https://dash.cloudflare.com/profile/api-tokens
      // In production (Vercel), the matching rewrite lives in `vercel.json`.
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
