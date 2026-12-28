import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5195";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  use: { baseURL, channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: "pnpm build && pnpm preview --host 127.0.0.1 --port 5195 --strictPort",
    url: baseURL,
  },
});
