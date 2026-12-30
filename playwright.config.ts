import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: 'uctan-uca', fullyParallel: true, workers: 4, timeout: 60000, use: { baseURL: 'http://localhost:4173', channel: 'chrome', viewport: { width: 1440, height: 900 } }, webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true } })
