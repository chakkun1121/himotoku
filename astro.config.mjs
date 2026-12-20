import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://himotoku.chakkun1121.com',
  vite: { plugins: [tailwindcss()] },
  srcDir: './site',
  publicDir: './site/public',
  outDir: './.astro/guide',
  build: { assets: 'site-assets' }
})
