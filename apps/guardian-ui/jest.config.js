const nextJest = require('next/jest');

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files
  dir: './',
});

/** @type {import('jest').Config} */
const customJestConfig = {
  testEnvironment: 'node',  // Use node environment to avoid canvas issues
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  // The tests in tests/export read the static export in out/, which only a
  // build makes: CI runs them after its build with SAFEOS_EXPORT=out, and the
  // plain run leaves them out.
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', ...(process.env.SAFEOS_EXPORT ? [] : ['/tests/export/'])],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
  ],
};

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config
const nextJestConfig = createJestConfig(customJestConfig);

// parse5 8.x and its sole dependency entities 9.x ship ESM-only builds;
// allow next/jest to transform them when jsdom is required inside Jest.
module.exports = async () => {
  const config = await nextJestConfig();
  config.transformIgnorePatterns = (config.transformIgnorePatterns ?? ['/node_modules/']).map((pattern) => {
    if (pattern === '/node_modules/') return '/node_modules/(?!(parse5|entities)/)';
    const match = pattern.match(/^\/node_modules\/\(\?!\((.+)\)\/\)$/);
    return match ? `/node_modules/(?!(${match[1]}|parse5|entities)/)` : pattern;
  });
  return config;
};
