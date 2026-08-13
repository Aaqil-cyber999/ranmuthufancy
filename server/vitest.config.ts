import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: { NODE_ENV: 'test', VITEST: 'true' },
    testTimeout: 60000,
    hookTimeout: 60000,
    // Concurrency tests mutate shared stock; run files serially in one process.
    fileParallelism: false,
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
});
