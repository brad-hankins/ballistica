import { defineConfig } from 'vite'

/** Classic scripts load from file:// and simple hosts. Vite's default module tags do not. */
function fileFriendlyHtml() {
  return {
    name: 'file-friendly-html',
    transformIndexHtml(html: string) {
      return html
        .replaceAll('<script type="module" crossorigin ', '<script defer ')
        .replaceAll('<link rel="stylesheet" crossorigin ', '<link rel="stylesheet" ')
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [fileFriendlyHtml()],
  build: {
    outDir: 'v1',
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
      },
    },
  },
})
