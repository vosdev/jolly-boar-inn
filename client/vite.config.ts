import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { svelte } from '@sveltejs/vite-plugin-svelte'
import { svelteTesting } from '@testing-library/svelte/vite'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

import { siteBranding } from './site-branding.ts'

// Dev server proxies /api and /ws to the FastAPI server on :8000.
//
// `lib/names.ts` imports `data/player-names.json`, `lib/pets.ts` `data/pets.json` and
// `data/assets.json`, `lib/map.ts` `data/map.json`, `lib/questionSchema.ts` the question
// schema and `lib/modeRules.ts` the mode rules from outside the client, so the dev server is allowed those files as well as its own
// root. A build needs nothing: Rollup reads them straight off the disk.
//
// `pnpm test` runs the component tests in jsdom. `svelteTesting` resolves Svelte's
// browser build rather than its server one, which is what `mount` needs, and unmounts
// whatever a test rendered once it finishes.
//
// `/VERSION` is read here, once, rather than imported: it is a plain text file at the repo
// root, the single source of the app's version (ideas/architecture.md, Versioning).
const APP_VERSION = readFileSync(new URL('../VERSION', import.meta.url), 'utf-8').trim()
// The commit the image is built from (Dockerfile). Unset in dev and tests.
const { BUILD_COMMIT, BUILD_TIMESTAMP } = process.env
const APP_BUILD =
  BUILD_COMMIT && BUILD_TIMESTAMP
    ? { commit: BUILD_COMMIT, timestamp: Number(BUILD_TIMESTAMP) }
    : null
const CHANGELOG_PATH = fileURLToPath(new URL('../CHANGELOG.md', import.meta.url))

/** Serves `/CHANGELOG.md` as `virtual:changelog`, avoiding Vite's `?raw` fs-allow check on parent files. */
function changelogPlugin(): Plugin {
  const virtualId = 'virtual:changelog'
  const resolvedId = `\0${virtualId}`
  return {
    name: 'jbi-changelog',
    resolveId(id) {
      if (id === virtualId) return resolvedId
    },
    load(id) {
      if (id !== resolvedId) return
      this.addWatchFile(CHANGELOG_PATH)
      return `export default ${JSON.stringify(readFileSync(CHANGELOG_PATH, 'utf-8'))}`
    },
  }
}

export default defineConfig({
  plugins: [svelte(), svelteTesting(), siteBranding(), changelogPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD__: JSON.stringify(APP_BUILD),
  },
  build: {
    // Vite inlines every file under 4 kB, and nearly every pet and item icon is: hundreds of
    // data URLs would put both whole catalogues in the script every visitor downloads. Left
    // as files, each is fetched when an <img> needs it.
    assetsInlineLimit: (file) => (/\/src\/assets\/(pets|items)\//.test(file) ? false : undefined),
  },
  test: {
    environment: 'jsdom',
    include: [
      'src/**/*.test.ts',
      'site-branding.test.ts',
      'theme-contract.test.ts',
      'lint.test.ts',
      'gen-protocol.test.ts',
    ],
    setupFiles: ['src/test-setup.ts'],
    // Vitest hands any other stylesheet over empty, `?raw` too; `lib/teams.test.ts` reads this one.
    css: { include: [/\/src\/app\.css/] },
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [
        '.',
        '../data/player-names.json',
        '../data/pets.json',
        '../data/assets.json',
        '../data/map.json',
        '../schema/question.schema.json',
        '../schema/modes.json',
      ],
    },
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: true },
      '/ws': { target: 'ws://localhost:8000', ws: true, changeOrigin: true },
    },
  },
})
