import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate', // Actualiza la app sola cuando haces cambios
      // Avisos de la agenda: el service worker generado carga también public/push-sw.js
      workbox: { importScripts: ['push-sw.js'] },
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'mask-icon.svg'],
      manifest: {
        name: 'CRM Directorio Médico', // Nombre completo
        short_name: 'CRM Médico',     // Nombre corto debajo del icono en el celular
        description: 'Gestión de clientes y agenda global',
        theme_color: '#367B8A',       // Tu color principal (el de la barra superior del celular)
        background_color: '#FAFAFA',
        display: 'standalone',        // Esto hace que se abra a pantalla completa sin la barra del navegador
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
})