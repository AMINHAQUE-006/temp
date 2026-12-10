"use client";
import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
export const configurationError =
  !config.apiKey || !config.authDomain || !config.projectId || !config.appId
    ? "Teamly needs Firebase configuration. Follow docs/SETUP.md and configure .env.local."
    : null;
let auth = null;
if (!configurationError) {
  const app =
    getApps().find((item) => item.name === "teamly-client") ||
    initializeApp(config, "teamly-client");
  auth = getAuth(app);
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
  if (emulator && !auth.emulatorConfig) {
    if (
      !config.projectId.startsWith("demo-") ||
      !/^http:\/\/(127\.0\.0\.1|localhost):9099$/.test(emulator)
    )
      throw new Error("Use a local Auth emulator with a demo-* project.");
    connectAuthEmulator(auth, emulator, { disableWarnings: true });
  }
}
export { auth };
