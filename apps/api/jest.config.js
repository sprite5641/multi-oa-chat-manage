/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@oa-chat-center/shared-types$': '<rootDir>/../../packages/shared-types/src/index.ts',
    // meilisearch is ESM-only — use a CJS manual mock for unit tests
    '^meilisearch$': '<rootDir>/__mocks__/meilisearch.js',
  },
};
