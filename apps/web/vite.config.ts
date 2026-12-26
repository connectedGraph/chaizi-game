import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const API_TARGET = process.env.CHAIZI_API_TARGET ?? 'http://127.0.0.1:8686';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: '拆字大王',
        short_name: '拆字大王',
        description: '点选大字笔画，拼出藏在里面的汉字。梗词关卡、每日一题、字库收集。',
        lang: 'zh-CN',
        theme_color: '#e9b44c',
        background_color: '#efe8db',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,webmanifest}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
  server: {
    port: 5280,
    host: '127.0.0.1',
    proxy: { '/api': { target: API_TARGET, changeOrigin: true } },
  },
  preview: {
    port: 5280,
    host: '127.0.0.1',
    proxy: { '/api': { target: API_TARGET, changeOrigin: true } },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
