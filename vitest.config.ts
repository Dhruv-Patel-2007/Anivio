import { resolve } from "node:path";
export default {
  resolve: { alias: { "@": resolve("src") } },
  test: { include: ["src/**/*.test.ts"] },
};
