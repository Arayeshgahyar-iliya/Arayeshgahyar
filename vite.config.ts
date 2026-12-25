import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {createHash} from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      // GitHub Pages ignores public/_headers, so ship a meta CSP in the
      // production build as defense-in-depth until the owner adds the
      // Cloudflare Transform Rule (docs/SECURITY_HEADERS_FA.md). Build
      // only: a meta CSP would break Vite HMR / AI Studio dev preview.
      // frame-ancestors/X-Frame-Options cannot be set via meta at all.
      {
        name: 'meta-csp-build-only',
        apply: 'build',
        transformIndexHtml(html: string): string {
          // The only inline script is the pre-paint theme script in
          // index.html; allow it by hash instead of 'unsafe-inline'
          // (Lighthouse Best Practices / CSP XSS audit). The hash is
          // computed from the exact built HTML, so it cannot drift.
          const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
            (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`
          );
          const csp =
            `default-src 'self'; script-src 'self' ${inlineScripts.join(' ')} https://challenges.cloudflare.com https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; font-src 'self' data:; img-src 'self' data: blob: https://challenges.cloudflare.com https://accounts.google.com https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://server.arcgisonline.com; connect-src 'self' https://challenges.cloudflare.com https://accounts.google.com; frame-src https://challenges.cloudflare.com https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests`;
          return html.replace(
            '<meta name="referrer" content="strict-origin-when-cross-origin" />',
            `<meta name="referrer" content="strict-origin-when-cross-origin" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
          );
        },
      },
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const indexHtml = path.join(distDir, 'index.html');
          if (fs.existsSync(indexHtml)) {
            // GitHub Pages SPA fallback for dynamic routes (/salon/:id, /contact, /login, /register, etc.)
            // Cloudflare Pages relies on public/_redirects (`/* /index.html 200`) without trailing-slash 308 redirects.
            fs.copyFileSync(indexHtml, path.join(distDir, '404.html'));
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      // React 19 already requires a modern browser; avoid legacy transforms.
      target: 'es2022',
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
