import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://doddasrinivasan.github.io',
  trailingSlash: 'always',
  // Hugo kept the whitespace between inline diagram labels, and reading time counts words across it.
  compressHTML: false,
  integrations: [mdx(), sitemap()],
  markdown: {
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    },
  },
});
