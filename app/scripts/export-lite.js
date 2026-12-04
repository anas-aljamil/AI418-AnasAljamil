// Builds the lite browser version (src/lib/edition.ts) into dist-lite: the same export as
// npm run export:web, with EXPO_PUBLIC_LITE=1. A script rather than an inline variable so the
// same command works in PowerShell, cmd and POSIX shells. --clear makes Metro bundle again, so
// a cached full build never ends up in dist-lite (and the other way round). npm runs it in app/.
const { spawnSync } = require('node:child_process');

const result = spawnSync(
  'npx',
  ['expo', 'export', '--platform', 'web', '--output-dir', 'dist-lite', '--clear'],
  {
    env: { ...process.env, EXPO_PUBLIC_LITE: '1' },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
);
process.exit(result.status ?? 1);
