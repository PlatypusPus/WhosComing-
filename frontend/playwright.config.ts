import { defineConfig } from '@playwright/test'

// Set SITE_URL to test a deployed website. Without it, both servers start locally.
const site = process.env.SITE_URL
const python = process.platform === 'win32' ? '.venv\\Scripts\\python' : '.venv/bin/python'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: { baseURL: site ?? 'http://localhost:5173', trace: 'retain-on-failure' },
  webServer: site
    ? undefined
    : [
        { command: `${python} -m uvicorn app.main:app --port 8000`, cwd: '../backend', url: 'http://localhost:8000/health' },
        { command: 'node node_modules/vite/bin/vite.js --port 5173 --strictPort', url: 'http://localhost:5173' },
      ],
})
