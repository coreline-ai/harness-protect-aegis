import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/**/__tests__/**/*.test.ts', 'examples/__tests__/**/*.test.ts'],
    testTimeout: 15000,
  },
})
