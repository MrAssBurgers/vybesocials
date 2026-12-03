import { defineConfig, loadEnv, normalizePath } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';
import { componentTagger } from 'lovable-tagger';
import { localPreviewFunctionsProxy, localPreviewStorageProxy } from './scripts/qa/local-preview-proxy';
// @ts-expect-error despia-local ships without TypeScript declarations
import { despiaLocalPlugin } from '@despia/local/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const localQa = env.VITE_FIREBASE_EMULATORS === 'true';
  if ((mode === 'local-qa' || localQa) && (!localQa || mode !== 'local-qa' || env.VITE_FIREBASE_PROJECT_ID !== 'demo-vybe-preview')) throw new Error('Use local-qa mode, VITE_FIREBASE_EMULATORS=true and demo-vybe-preview for the isolated preview.');
  // Always emit despia/local.json (Native Offline). VITE_OFFLINE_MODE=pwa only
  // affects client SW strategy — never skip the Despia manifest or deployed_at stalls.
  const offlineMode = env.VITE_OFFLINE_MODE || 'despia-local';
  const useDespiaLocal = true;

  const firebaseEnvKeys = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID',
    'VITE_FIREBASE_MEASUREMENT_ID',
    'VITE_FIREBASE_FUNCTIONS_REGION',
    'VITE_FIREBASE_VAPID_KEY',
    'VITE_FIREBASE_APP_CHECK_RECAPTCHA_SITE_KEY',
    'VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN',
    'VITE_FIREBASE_APP_CHECK_PROVIDER',
    'VITE_MAINTENANCE_MODE',
    'VITE_MAINTENANCE_MESSAGE',
    'VITE_MAPBOX_ACCESS_TOKEN',
  ] as const;

  const firebaseDefine = Object.fromEntries(
    firebaseEnvKeys.map((key) => [key, JSON.stringify(env[key] ?? '')]),
  );

  return {
    // Tests and the retained live preview run together. Sharing optimized files
    // lets one process invalidate the other's lazy map dependency URLs (504).
    cacheDir: path.resolve(process.cwd(), 'node_modules', '.vite', `vybe-${mode}`),
    server: {
      host: '127.0.0.1',
      port: 8080,
      strictPort: false,
      open: false,
      // Keep browser callable transport on the QA origin; the real emulator
      // still handles authentication, validation and all data operations.
      proxy: localQa ? { ...localPreviewFunctionsProxy(true), ...localPreviewStorageProxy(true) } : undefined,
      // Keep Firebase and other live APIs blocked in QA. Mapbox is the explicit
      // map renderer exception, restricted to its documented resource paths.
      // This is not a general network sandbox for arbitrary user-authored code.
      ...(localQa ? { headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* https://api.mapbox.com/v4/ https://api.mapbox.com/raster/v1/ https://api.mapbox.com/rasterarrays/v1/ https://api.mapbox.com/styles/v1/mapbox/ https://api.mapbox.com/fonts/v1/mapbox/ https://api.mapbox.com/models/v1/mapbox/ https://api.mapbox.com/mapbox-gl-js/ https://api.mapbox.com/map-sessions/v1 https://events.mapbox.com/events/v2; img-src 'self' data: blob: http://127.0.0.1:* https://tile.openstreetmap.org; media-src 'self' blob: http://127.0.0.1:*; font-src 'self' data:; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'" } } : {}),
      // Local QA profiles and scratch artifacts can contain OS-locked files.
      watch: { ignored: [normalizePath(path.resolve(__dirname, 'work')) + '/**', '**/.godot/**', '**/bin/**', '**/obj/**', '**/*.test.ts', '**/*.test.tsx'] },
    },
    define: {
      ...firebaseDefine,
      'import.meta.env.VITE_OFFLINE_MODE': JSON.stringify(offlineMode),
    },
    plugins: [
      react(),
      useDespiaLocal && despiaLocalPlugin({ outDir: 'dist', entryHtml: 'index.html' }),
      mode === 'development' && componentTagger(),
    ].filter(Boolean),
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Content-hashed primary entry forces Despia OTA to download each build.
          // postbuild-offline also creates /assets/app.js as a stable recovery alias.
          entryFileNames: 'assets/app-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router-dom'],
            'vendor-ui': [
              '@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', '@radix-ui/react-tabs',
              '@radix-ui/react-tooltip', '@radix-ui/react-popover', '@radix-ui/react-select',
              '@radix-ui/react-switch', '@radix-ui/react-checkbox', '@radix-ui/react-avatar',
              '@radix-ui/react-scroll-area', '@radix-ui/react-separator', '@radix-ui/react-label',
              '@radix-ui/react-slot', '@radix-ui/react-toast', '@radix-ui/react-accordion',
              '@radix-ui/react-collapsible', '@radix-ui/react-toggle', '@radix-ui/react-toggle-group',
              '@radix-ui/react-radio-group', '@radix-ui/react-slider', '@radix-ui/react-progress',
              '@radix-ui/react-hover-card', '@radix-ui/react-alert-dialog', '@radix-ui/react-context-menu',
              '@radix-ui/react-menubar', '@radix-ui/react-navigation-menu', '@radix-ui/react-aspect-ratio',
            ],
            'vendor-query': ['@tanstack/react-query'],
            'vendor-motion': ['framer-motion'],
            'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/functions'],
            'vendor-i18n': ['i18next', 'react-i18next', 'i18next-browser-languagedetector'],
            'vendor-date': ['date-fns'],
            'vendor-recharts': ['recharts'],
            'vendor-forms': ['react-hook-form', '@hookform/resolvers', 'zod'],
            'vendor-styling': ['class-variance-authority', 'clsx', 'tailwind-merge'],
            // One icon chunk instead of ~150 sub-kilobyte files fetched one by one on launch.
            'vendor-icons': ['lucide-react'],
            // Heavy vendors load only via dynamic import (mapbox / livekit / purchases-js).
          },
        },
      },
      minify: 'esbuild',
      target: 'esnext',
      chunkSizeWarningLimit: 1000,
    },
    optimizeDeps: {
      // The app has hundreds of lazy routes. Do not hold /src/main.tsx until
      // Vite finishes crawling the entire source tree; discovery can continue
      // in the background and add uncommon dependencies as routes open.
      holdUntilCrawlEnd: false,
      include: [
        'react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-router-dom',
        '@tanstack/react-query', '@tanstack/react-query-persist-client',
        'framer-motion',
        'firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/functions',
        'lucide-react',
        'clsx', 'tailwind-merge', 'class-variance-authority',
        'date-fns',
        'i18next', 'react-i18next', 'i18next-browser-languagedetector',
        'zod', 'react-hook-form', '@hookform/resolvers/zod',
      ],
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  };
});
