import { createHash } from "node:crypto";
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

export function validateProject(env = process.env) {
  const projectId = env.FIREBASE_PROJECT_ID;
  const retiredFingerprints = [
    "7d959e7209a9b94b8985335a6e9bc28e2df997631143b4fc92e8e4d2de2ac7a9",
  ];
  if (
    projectId &&
    retiredFingerprints.includes(
      createHash("sha256").update(projectId).digest("hex"),
    )
  )
    throw new Error(
      "The retired Firebase project is blocked. Configure your own new project.",
    );
  if (
    !projectId ||
    projectId !== env.TEAMLY_ALLOWED_FIREBASE_PROJECT_ID ||
    projectId !== env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  ) {
    throw new Error(
      "Configure matching FIREBASE_PROJECT_ID, TEAMLY_ALLOWED_FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_PROJECT_ID for your new Teamly project.",
    );
  }
  if (!/^[a-z][a-z0-9-]{4,62}$/.test(projectId))
    throw new Error("Invalid Firebase project ID.");
  const emulator = Boolean(
    env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST,
  );
  if (
    emulator &&
    (!projectId.startsWith("demo-") ||
      !env.FIREBASE_AUTH_EMULATOR_HOST ||
      !env.FIRESTORE_EMULATOR_HOST)
  ) {
    throw new Error(
      "Use a demo-* project and both Auth and Firestore emulators together to avoid live service access.",
    );
  }
  if (emulator) {
    for (const [field, port] of [
      ["FIREBASE_AUTH_EMULATOR_HOST", 9099],
      ["FIRESTORE_EMULATOR_HOST", 8080],
    ]) {
      if (
        !["127.0.0.1", "localhost"].some(
          (host) => env[field] === `${host}:${port}`,
        )
      )
        throw new Error(
          "Use a demo-project emulator on the documented local ports only.",
        );
    }
  }
  if (!emulator && projectId.startsWith("demo-"))
    throw new Error("demo-* projects require emulators.");
  if (Boolean(env.FIREBASE_CLIENT_EMAIL) !== Boolean(env.FIREBASE_PRIVATE_KEY))
    throw new Error(
      "Supply both Admin credential fields or use Application Default Credentials.",
    );
  if (
    env.FIREBASE_CLIENT_EMAIL &&
    !env.FIREBASE_CLIENT_EMAIL.endsWith(`@${projectId}.iam.gserviceaccount.com`)
  )
    throw new Error("Service account must belong to the configured project.");
  return { projectId, emulator };
}

export function getAdminApp() {
  const config = validateProject();
  const existing = getApps().find((app) => app.name === "teamly");
  if (existing) return existing;
  const credential = config.emulator
    ? undefined
    : process.env.FIREBASE_PRIVATE_KEY
      ? cert({
          projectId: config.projectId,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
        })
      : applicationDefault();
  return initializeApp(
    {
      projectId: config.projectId,
      ...(credential && { credential }),
    },
    "teamly",
  );
}
