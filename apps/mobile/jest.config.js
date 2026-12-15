/**
 * Jest for the mobile app. jest-expo supplies the React Native
 * environment and babel transform; its preset object is spread (rather than
 * named via `preset`) so the moduleNameMapper addition merges instead of
 * replacing. No test talks to a real backend — @/lib/supabase is mocked
 * globally in jest.setup.ts.
 */
const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  ...expoPreset,
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    ...expoPreset.moduleNameMapper,
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  // Screen tests live in src/__tests__/screens, NOT under src/app — files in
  // the routes directory would become expo-router routes.
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.@(ts|tsx)'],
};
