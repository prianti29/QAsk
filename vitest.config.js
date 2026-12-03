import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.js'],
    // Unit tests use a small fixture index instead of data/index.json, and need no API key.
    env: {
      INDEX_FILE: path.resolve('tests/fixtures/index.json'),
      AI_PROVIDER: 'Claude',
      AI_PROVIDER: 'Gemini',
      ANTHROPIC_API_KEY: '',
      GOOGLE_API_KEY: '',
    },
  },
});
