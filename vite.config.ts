import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const indexHtml = path.join(distDir, 'index.html');
          if (fs.existsSync(indexHtml)) {
            // GitHub Pages SPA fallback for dynamic routes (/salon/:id, /product/:id, etc.)
            fs.copyFileSync(indexHtml, path.join(distDir, '404.html'));

            // Direct HTTP 200 entrypoints for static public routes (never expose hidden console paths)
            const staticPublicRoutes = [
              'login',
              'salons',
              'booking',
              'store',
              'verified',
              'complaints',
              'partner-register',
              'about',
              'contact',
              'legal',
              'legal/terms',
              'legal/privacy',
              'legal/cookies',
              'legal/payment',
              'terms',
              'privacy',
              'account',
            ];
            for (const route of staticPublicRoutes) {
              const targetDir = path.join(distDir, route);
              fs.mkdirSync(targetDir, {recursive: true});
              fs.copyFileSync(indexHtml, path.join(targetDir, 'index.html'));
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/react-router')) {
              return 'router-vendor';
            }
            if (id.includes('node_modules/leaflet')) {
              return 'leaflet-vendor';
            }
          },
        },
      },
    },
    server: {
      // Allow AI Studio / Cloud Run preview domains in dev middleware mode
      allowedHosts: ['.run.app', '.googleusercontent.com', '.google.com', 'localhost', '127.0.0.1'],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
