import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/db/**/*.test.ts'],
    globalSetup: ['tests/helpers/globalSetup.ts'],
    fileParallelism: false, // db tests share one database
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
