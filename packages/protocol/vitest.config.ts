import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  test: {
    reporters: ['default'],
    include: ['test/**/*.test.ts'],
    setupFiles: mode === 'portable' ? ['./test/digest-only.ts'] : [],
    provide: { portableRun: mode === 'portable' },
  },
}));
