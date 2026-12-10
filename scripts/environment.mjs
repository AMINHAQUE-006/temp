import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { deleteApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp, validateProject } from "../src/firebase/admin-config.mjs";
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
export function context() {
  validateProject();
  const orgId = process.env.TEAMLY_ORGANIZATION_ID || "teamly";
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(orgId))
    throw new Error("Invalid TEAMLY_ORGANIZATION_ID.");
  const app = getAdminApp(),
    db = getFirestore(app),
    auth = getAuth(app);
  return { db, auth, org: db.collection("organizations").doc(orgId), orgId };
}
export async function run(task) {
  try {
    await task();
  } catch (error) {
    const safeMessage =
      /^(Configure |Use a demo-|Invalid TEAMLY_|Supply both |Service account must |Storage bucket must |The retired Firebase |Primary administrator differs|Organization ownership conflict|User belongs |Administrator belongs |Run setup:admin|Fixture ID collides|demo-)/.test(
        error.message || "",
      );
    console.error(
      "Initialization failed.",
      error.code
        ? `Code: ${error.code}`
        : safeMessage
          ? error.message
          : "Check configuration and target organization ownership. No credentials are logged.",
    );
    process.exitCode = 1;
  } finally {
    for (const app of getApps()) {
      await getFirestore(app)
        .terminate()
        .catch(() => {});
      await deleteApp(app);
    }
  }
}
