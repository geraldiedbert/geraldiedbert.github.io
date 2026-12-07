// @ts-check
import { defineConfig } from 'astro/config';

// Static output, served by GitHub Pages at the domain root.
export default defineConfig({
  site: 'https://geraldiedbert.github.io',
  // Lets album.ts fetch the post on click. Links only prefetch when asked (no hover prefetch).
  prefetch: { prefetchAll: false, defaultStrategy: 'tap' },
  markdown: {
    shikiConfig: { theme: 'github-light' },
  },
});
