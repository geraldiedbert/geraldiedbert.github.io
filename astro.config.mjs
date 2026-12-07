// @ts-check
import { defineConfig } from 'astro/config';

// Static output, served by GitHub Pages at the domain root.
export default defineConfig({
  site: 'https://geraldiedbert.github.io',
  markdown: {
    shikiConfig: { theme: 'github-light' },
  },
});
