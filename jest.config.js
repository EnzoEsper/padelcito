// react-test-renderer is a transitive dependency a patch behind react (19.2.0 vs 19.2.3), which
// @testing-library/react-native rejects on import. Remove once the versions match.
process.env.RNTL_SKIP_DEPS_CHECK = '1';

/** @type {import('jest').Config} */
module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@shopify/flash-list|@sentry/react-native|nativewind|react-native-css|@gorhom/bottom-sheet|react-native-reanimated|react-native-gesture-handler)',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testPathIgnorePatterns: ['/node_modules/', '/supabase/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/types/**'],
};
