import { defineConfig } from '@playwright/test'

const deployed = process.env.HEXIGRAPH_URL

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: deployed ?? 'http://127.0.0.1:4173/Hexigraph/',
    viewport: { width: 380, height: 590 },
  },
  webServer: deployed ? undefined : {
    command: 'pnpm preview --host 127.0.0.1 --port 4173 --strictPort',
    port: 4173,
  },
})
