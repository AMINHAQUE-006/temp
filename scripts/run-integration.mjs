import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { once } from "node:events";
if (!process.env.npm_execpath)
  throw new Error("Run this script through npm run test:integration.");
// Firebase CLI debug mode can log child environments; never inherit it.
const child = spawn(
  process.execPath,
  [
    join(dirname(process.env.npm_execpath), "npx-cli.js"),
    "--yes",
    "firebase-tools@14.27.0",
    "emulators:exec",
    "--project",
    "demo-teamly",
    "--only",
    "auth,firestore",
    "node scripts/integration.mjs",
  ],
  {
    stdio: "inherit",
    env: { ...process.env, DEBUG: "", FIREBASE_DEBUG_MODE: "" },
  },
);
const [code] = await once(child, "exit");
process.exitCode = code ?? 1;
