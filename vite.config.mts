import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import vueJsx from '@vitejs/plugin-vue-jsx';
import { resolve } from 'path';

export default defineConfig({
  plugins: [vue(), vueJsx()],
  root: 'src/renderer',
  // MW-124 [review windows__crossfe 1]: the SPA is served under the /app
  // prefix (router base + the app:// handler's prefix law), and the handler
  // answers EVERY route (deep-route reloads included) with this index.html.
  // With base './' the emitted asset URLs resolved against the ROUTE on a
  // 2-segment reload (/app/player/3 → /app/player/assets/…) → ENOENT →
  // index.html served as a module script → text/html refused → boot-splash
  // death. Origin-rooted '/app/' makes resolution route-depth-independent.
  base: '/app/',
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    // windows-066 / S-win-047: 'hidden' emits the .map files (they ride the
    // asar via build.files' dist/** entry) WITHOUT a sourceMappingURL comment
    // in the bundle. The forwarded renderer faults (shell:renderer-error)
    // carry lineno/colno of the SHIPPED file — with maps shipped alongside,
    // those coordinates stay reproducible to source, while devtools never
    // fetches them and the served JS leaks no source paths.
    sourcemap: 'hidden',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'src/renderer/index.html')
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/renderer')
    }
  }
});
