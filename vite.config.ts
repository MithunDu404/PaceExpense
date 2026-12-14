import { defineConfig, loadEnv, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** The account build is a blank page without these, so stop the build instead. */
function checkSupabaseEnv(mode: string) {
  const env = loadEnv(mode, __dirname, 'VITE_');
  const url = env.VITE_SUPABASE_URL ?? '';
  const key = env.VITE_SUPABASE_ANON_KEY ?? '';
  if (!URL.canParse(url)) throw new Error('VITE_SUPABASE_URL is missing or is not a web address. Copy the Project URL from Supabase.');
  if (!key) throw new Error('VITE_SUPABASE_ANON_KEY is missing. Copy the publishable key from Supabase.');
  const role = key.split('.').length === 3 ? JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role : undefined;
  if (key.startsWith('sb_secret_') || role === 'service_role') {
    throw new Error('VITE_SUPABASE_ANON_KEY holds a secret key, which every visitor could read. Use the publishable key, and replace the secret one in Supabase.');
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const isOffline = mode === 'offline';
  if (!isOffline && command === 'build') checkSupabaseEnv(mode);

  const manualChunks: Record<string, string[]> = isOffline
    ? {
        tanstack: ['@tanstack/react-table', '@tanstack/react-query'],
        dexie: ['dexie'],
      }
    : {
        supabase: ['@supabase/supabase-js'],
        tanstack: ['@tanstack/react-table', '@tanstack/react-query'],
      };

  const plugins: PluginOption[] = [
    react(),
    tailwindcss(),
  ];

  plugins.push(
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'maskable-512x512.png'],
      manifest: {
        name: 'Pace',
        short_name: 'Pace',
        description: isOffline ? 'Spending, budgets and goals, kept on your device.' : 'Spending, budgets and goals, in your own account.',
        // Must match --color-canvas in src/styles/tokens.css (dark default),
        // otherwise the splash screen flashes a lighter panel before paint.
        theme_color: '#101214',
        background_color: '#101214',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
      },
    })
  );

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
      outDir: isOffline ? 'dist' : 'dist-cloud',
      rollupOptions: {
        output: {
          manualChunks,
        },
      },
    },
  };
});
