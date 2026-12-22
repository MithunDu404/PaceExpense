import { defineConfig, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NEON } from './server/neon.ts'
import hosting from './vercel.json' with { type: 'json' }

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Sends /api/auth and /api/data on to Neon, as vercel.json does for the published app. */
function neonProxy() {
  const to = (from: string, url: string) => {
    const { origin, pathname } = new URL(url);
    return { target: origin, changeOrigin: true, rewrite: (p: string) => p.replace(from, pathname) };
  };
  return { '/api/auth': to('/api/auth', NEON.auth), '/api/data': to('/api/data', NEON.data) };
}

/** What the published app may load and reach. A preview, and so the browser tests, run under it too. */
const POLICY = 'Content-Security-Policy';
const policy = hosting.headers.flatMap(h => h.headers).find(h => h.key === POLICY);
if (!policy) throw new Error(`vercel.json has no ${POLICY}.`);

/** Lets the browser fetch the text fonts before it has read the CSS. */
const fontHints: PluginOption = {
  name: 'pace-font-hints',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) => Object.keys(bundle ?? {}).filter(f => /plex-sans-latin(-ext)?-wght-normal.*\.woff2$/.test(f))
      .map(f => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: '' }, injectTo: 'head' as const })),
  },
};

/** Ships the static landing page with the published app, at /welcome/. */
const landingPage: PluginOption = {
  name: 'pace-landing-page',
  apply: 'build',
  writeBundle({ dir }) {
    const from = path.resolve(__dirname, 'landing');
    cpSync(from, path.join(dir!, 'welcome'), {
      recursive: true,
      filter: src => path.relative(from, src).split(path.sep)[0] !== 'tools',
    });
  },
};

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const isOffline = mode === 'offline';
  const proxy = isOffline || command === 'build' ? undefined : neonProxy();

  const manualChunks: Record<string, string[]> = {
    tanstack: ['@tanstack/react-query'],
    ...(isOffline && { dexie: ['dexie'] }),
  };

  const plugins: PluginOption[] = [
    react(),
    tailwindcss(),
    fontHints,
    ...(isOffline ? [] : [landingPage]),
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
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Alphabets the app itself never shows; a browser that meets one fetches it then.
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,vietnamese}-*', 'welcome/**'],
        navigateFallbackDenylist: [/^\/api\//, /^\/welcome(\/|$)/],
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
      },
    },
    plugins,
    server: { proxy },
    preview: { proxy, headers: { [POLICY]: policy.value } },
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
