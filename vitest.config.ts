import { defineConfig } from 'vitest/config';

// The machine is shared with others
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], maxWorkers: 4 } });
