import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Integration test files share one database (gudbi_test) and one migration state, and
    // db.integration rolls every migration back and forth, so files run one at a time.
    fileParallelism: false,
  },
});
