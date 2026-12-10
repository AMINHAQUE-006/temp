import "server-only";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "./admin-config.mjs";

// Lazy: builds and public pages never require or contact a configured Firebase project.
export const adminAuth = () => getAuth(getAdminApp());
export const database = () => getFirestore(getAdminApp());
