import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    open: true,
  },
  publicDir: 'public',
  // Cache-bust asset URLs per build so an updated APK never serves a stale
  // label/volume file out of the WebView disk cache.
  define: {
    __ASSET_VERSION__: JSON.stringify(String(Date.now())),
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
});