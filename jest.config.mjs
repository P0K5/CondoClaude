import nextJest from "next/jest.js";

const createJestConfig = nextJest({ dir: "./" });

// Jest runs the React component tests (*.test.tsx) and lib/ tests.
// Other *.test.ts files are standalone tsx scripts run by `npm run test:unit`.
export default createJestConfig({
  // jsdom plus the web Fetch API globals (Request, Response, ...) that Next.js server code needs.
  testEnvironment: "jest-fixed-jsdom",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  testMatch: ["<rootDir>/**/*.test.tsx", "<rootDir>/lib/**/*.test.ts"],
  testPathIgnorePatterns: ["/node_modules/", "/.next/", "/e2e/"],
  extensionsToTreatAsEsm: [".ts", ".tsx"],
  transformIgnorePatterns: [
    "node_modules/(?!(react-markdown|remark-gfm|rehype-sanitize|mdast-util-to-jsx-runtime)/)",
  ],
});
