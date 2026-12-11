/**
 * =============================================================================
 * CONFIGURATION DE VITE (outil qui lance et compile le frontend)
 * =============================================================================
 *   npm run dev    -> frontend en développement : http://localhost:5175
 *   npm run build  -> version finale dans le dossier dist/
 * =============================================================================
 */
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],

  resolve: {
    // "@/..." désigne le dossier src/ (ex. import http from '@/api/http')
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },

  server: {
    port: 5175,
    strictPort: true,
    // true = accessible depuis les autres postes / tablettes du réseau local
    host: true,
    // Les appels /api sont transmis au backend NestJS (port 3010).
    // Autre backend : API_CIBLE=http://192.168.1.10:3010 npm run dev
    proxy: {
      '/api': { target: process.env.API_CIBLE || 'http://localhost:3010', changeOrigin: true },
    },
  },
})
