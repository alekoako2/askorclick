import { defineConfig } from 'vite';

/** Every example is a page of its own. */
const pages = ['index.html', 'greenhouse/index.html', 'herbarium/index.html'];

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  build: {
    rollupOptions: { input: pages.map((page) => new URL(page, import.meta.url).pathname) },
  },
});
