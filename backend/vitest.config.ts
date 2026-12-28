import { defineConfig } from 'vitest/config';

// Known problem: on Windows, about 1 test process in 10 dies with "Worker exited unexpectedly"
// and code 3221226505. It has not happened on Linux (CI), nor to the API itself in 48 runs under
// load. The cause is not known; switching off V8's compilers one by one did not help.
// Run the named file again: npm test -w @medaxis/backend -- <file name>
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: 'tests/global-setup.ts',
    // Some tests act out a whole morning, one request after another.
    testTimeout: 20_000,
  },
});
