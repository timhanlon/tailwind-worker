import { defineConfig } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'

export default defineConfig({
  plugins: [
    cloudflare(),
  ],
  server: {
    cors: true,
  },
  optimizeDeps: {
    exclude: ['tailwindcss']
  },
})