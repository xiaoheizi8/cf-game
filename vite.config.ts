import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5183,
    strictPort: false,
    watch: {
      ignored: ['**/.*', '**/*.tmp', '**/tools/**', '**/node_modules/**', '**/dist/**']
    }
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600
  }
});
