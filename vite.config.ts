import { defineConfig, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isOffline = mode === 'offline';

  const manualChunks: Record<string, string[]> = isOffline
    ? {
        recharts: ['recharts'],
        tanstack: ['@tanstack/react-table', '@tanstack/react-query'],
        dexie: ['dexie'],
      }
    : {
        recharts: ['recharts'],
        supabase: ['@supabase/supabase-js'],
        tanstack: ['@tanstack/react-table', '@tanstack/react-query'],
      };

  const plugins: PluginOption[] = [
    react(),
    tailwindcss(),
  ];

  if (isOffline) {
    plugins.push(
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['favicon.png', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'maskable-512x512.png'],
        manifest: {
          name: 'Pace – Offline Finance',
          short_name: 'Pace',
          description: 'Track spending and manage budgets offline with 100% on-device privacy.',
          // Must match --color-canvas in src/styles/tokens.css (dark default),
          // otherwise the splash screen flashes a lighter panel before paint.
          theme_color: '#101214',
          background_color: '#101214',
          display: 'standalone',
          orientation: 'portrait',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
      })
    );
  } else {
    plugins.push({
      name: 'virtual-pwa-stub',
      resolveId(id) {
        if (id === 'virtual:pwa-register/react') return '\0virtual:pwa-register/react';
      },
      load(id) {
        if (id === '\0virtual:pwa-register/react') {
          return 'export function useRegisterSW() { return { needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker: () => {} }; }';
        }
      },
    });
  }

  return {
    resolve: {
      alias: {
        '@/': `${path.resolve(__dirname, 'src')}/`,
        '@data-impl': isOffline
          ? path.resolve(__dirname, 'src/shared/data/local.ts')
          : path.resolve(__dirname, 'src/shared/data/cloud.ts'),
        '@auth-impl': isOffline
          ? path.resolve(__dirname, 'src/shared/context/auth/LocalAuth.tsx')
          : path.resolve(__dirname, 'src/shared/context/auth/CloudAuth.tsx'),
        '@ai-impl': isOffline
          ? path.resolve(__dirname, 'src/shared/ai/stub.ts')
          : path.resolve(__dirname, 'src/shared/ai/cloud.ts'),
      },
    },
    plugins,
    build: {
      outDir: isOffline ? 'dist-offline' : 'dist',
      rollupOptions: {
        output: {
          manualChunks,
        },
      },
    },
  };
});
