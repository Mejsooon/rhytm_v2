module.exports = {
  preset: "jest-expo/ios",
  resolver: "react-native-reanimated/jest/resolver.js",
  setupFiles: ["react-native-gesture-handler/jestSetup.js"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  // Files in ../src take their packages from here, as in metro.config.js
  modulePaths: ["<rootDir>/node_modules"],
  moduleNameMapper: {
    "^~/(.*)$": "<rootDir>/src/$1",
    "^@/(.*)$": "<rootDir>/../src/$1",
    "^lucide-react-native/icons/(.*)$": "<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js",
  },
  // Not <rootDir>/…: on Windows it finds nothing in a path with a dot folder, such as a worktree in .claude
  testMatch: ["**/src/**/*.test.{ts,tsx}"],
  passWithNoTests: false,
};
