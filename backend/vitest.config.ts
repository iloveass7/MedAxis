import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: 'tests/global-setup.ts',
    // On Windows, about 1 test process in 10 died without a message. The API did not, in 48 runs
    // under load outside Vitest. Crashes stopped with the simpler WebAssembly compiler, which
    // runs Prisma's query engine. The exact cause is not known.
    execArgv: ['--liftoff-only'],
  },
});
