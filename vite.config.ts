import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt' y no 'autoUpdate': la versión nueva espera a que la persona apriete
      // "Actualizar" — ver AvisoVersionNueva.tsx. Con autoUpdate se instalaba sola pero recién
      // tomaba el control en la carga SIGUIENTE, así que el refresh que uno hace justo después de
      // publicar un arreglo seguía mostrando la versión vieja.
      registerType: 'prompt',
      includeAssets: ['favicon-32.png', 'favicon-16.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'FinCorp — Comparador de préstamos',
        short_name: 'FinCorp',
        description: 'Comparador de préstamos personales, prendarios, hipotecarios y para jubilados de bancos argentinos.',
        lang: 'es-AR',
        start_url: '/',
        display: 'standalone',
        background_color: '#020B26',
        theme_color: '#0052FF',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // webp incluido: las capturas de la landing se sirven en ese formato y, sin esto, el
        // service worker precachearía solo el PNG de respaldo — el peor de los dos mundos,
        // porque se descarga el pesado y igual no queda disponible sin conexión.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico}'],
        // skipWaiting ya no va acá: lo dispara el botón "Actualizar" (updateServiceWorker(true)).
        // Ponerlo fijo cambiaría el código abajo de los pies de una pantalla abierta. El riesgo que
        // cubría —una pestaña vieja pidiendo un chunk JS que ya no existe, 404 que devuelve el
        // index.html y el navegador rechaza por MIME type— sigue cubierto porque globPatterns
        // precachea TODOS los .js: la pestaña vieja se sirve de su propio caché y no sale a la red.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Las librerías, cada una en su propio archivo y siempre el mismo.
        //
        // Sin esto, el empaquetador reparte los módulos como le conviene, y un cambio de una línea
        // en una pantalla reacomoda archivos que no tienen nada que ver: medido entre dos
        // versiones que se diferenciaban SOLO en el momento en que se dispara el backup, cambiaban
        // 1.413 KB de 2.790 —la mitad del paquete— incluidos los cuatro archivos de la librería de
        // gráficos, que nadie había tocado. Eso es lo que la persona vuelve a bajar cada vez que
        // actualiza, y en una conexión floja se siente.
        //
        // Separadas así, estas librerías sólo cambian de nombre cuando se actualiza la dependencia
        // —casi nunca—, y una actualización normal baja sólo el código propio que cambió.
        //
        // El orden importa: se devuelve el PRIMER grupo que coincide. react-dom contiene "react",
        // así que si "react" se mirara antes se llevaría puesto a react-dom.
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return
          if (id.includes('firebase') || id.includes('@firebase')) return 'vendor-firebase'
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory')) return 'vendor-graficos'
          if (id.includes('jspdf')) return 'vendor-pdf'
          if (id.includes('xlsx') || id.includes('exceljs')) return 'vendor-excel'
          if (id.includes('react-router')) return 'vendor-router'
          if (id.includes('react-dom') || id.includes('scheduler')) return 'vendor-react'
          if (id.includes('/react/') || id.includes('react/jsx')) return 'vendor-react'
          if (id.includes('lucide-react')) return 'vendor-iconos'
          return 'vendor'
        },
      },
    },
  },
})
