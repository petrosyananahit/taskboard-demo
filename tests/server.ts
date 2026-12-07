import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

/** Starts the real app with an empty temporary database. */
export default async function setup() {
  const state = mkdtempSync(join(tmpdir(), "taskboard-"));
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "taskboard-demo", "--local", "--persist-to", state], { env: { ...process.env, CI: "1" }, stdio: "pipe" });
  process.env.TEST_STATE = state;
  const server = await createServer({ configFile: "vite.config.ts", logLevel: "error", server: { port: 5399, strictPort: true } });
  await server.listen();
  return async () => {
    await server.close();
    rmSync(state, { recursive: true, force: true });
  };
}
