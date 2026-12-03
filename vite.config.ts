import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 4204,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
