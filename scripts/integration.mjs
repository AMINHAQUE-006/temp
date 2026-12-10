import nextEnv from "@next/env";
import {
  mongoStorage,
  closeMongoStorage,
} from "../src/lib/storage/mongodb.mjs";
nextEnv.loadEnvConfig(process.cwd());
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp, validateProject } from "../src/firebase/admin-config.mjs";

const runId = randomBytes(5).toString("hex");
const primaryEmail = `amin.${runId}@example.invalid`;
// Fail closed: this test creates data and is strictly local-emulator-only.
Object.assign(process.env, {
  FIREBASE_PROJECT_ID: "demo-teamly",
  TEAMLY_ALLOWED_FIREBASE_PROJECT_ID: "demo-teamly",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-teamly",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  TEAMLY_ORGANIZATION_ID: `integration-${runId}`,
  TEAMLY_ADMIN_NAME: "Amin",
  TEAMLY_ADMIN_EMAIL: primaryEmail,
  FIREBASE_CLIENT_EMAIL: "",
  FIREBASE_PRIVATE_KEY: "",
  GOOGLE_APPLICATION_CREDENTIALS: "",
});
assert.equal(validateProject().emulator, true);
const app = getAdminApp(),
  auth = getAuth(app),
  db = getFirestore(app);
let count = 0;
const testGridfsIds = new Set();
function check(label) {
  console.log(`PASS ${++count}: ${label}`);
}
async function script(file) {
  const child = spawn(process.execPath, [file], {
    env: { ...process.env, MONGODB_URI: "unavailable-for-initialization-test" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (b) => (output += b));
  child.stderr.on("data", (b) => (output += b));
  const [code] = await once(child, "exit");
  assert.equal(code, 0, `${file} failed: ${output}`);
}
await script("scripts/setup-admin.mjs");
await script("scripts/setup-admin.mjs");
const primary = await auth.getUserByEmail(primaryEmail);
assert.equal(
  (
    await db
      .collection("organizations")
      .doc(process.env.TEAMLY_ORGANIZATION_ID)
      .get()
  ).data().primaryAdminUid,
  primary.uid,
);
check("administrator bootstrap can be repeated without duplicate records");
await script("scripts/seed-demo.mjs");
const org = db
  .collection("organizations")
  .doc(process.env.TEAMLY_ORGANIZATION_ID);
const original = (await org.collection("employees").get()).size;
await script("scripts/seed-demo.mjs");
assert.equal((await org.collection("employees").get()).size, original);
check("demo seed is idempotent");
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", "3018", "-H", "127.0.0.1"],
  { env: process.env, stdio: ["ignore", "pipe", "pipe"] },
);
let logs = "";
server.stdout.on("data", (b) => (logs += b));
server.stderr.on("data", (b) => (logs += b));
const base = "http://127.0.0.1:3018/api/v1/";
async function call(path, token, method = "GET", body) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(!form &&
        body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && { body: form ? body : JSON.stringify(body) }),
  });
  const result = await response.json();
  return { status: response.status, ...result };
}
async function tokenFor(user) {
  const password = randomBytes(24).toString("base64url");
  await auth.updateUser(user.uid, { password });
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  const result = await response.json();
  assert.ok(result.idToken, "Emulator sign-in failed");
  return result.idToken;
}
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch("http://127.0.0.1:3018/api/health")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(ready, `Application did not start: ${logs}`);
  assert.equal((await call("me")).status, 401);
  assert.equal((await call("me", "invalid")).status, 401);
  check("protected REST routes return JSON 401 for missing or invalid tokens");
  const admin = await tokenFor(primary);
  const dept = await call("departments", admin, "POST", {
    name: "Integration",
    minimumStaffing: 2,
  });
  assert.equal(dept.status, 201);
  const first = await call("employees", admin, "POST", {
    name: "First Example",
    email: `first.${runId}@example.invalid`,
    departmentId: dept.data.id,
  });
  assert.equal(first.status, 201);
  const second = await call("employees", admin, "POST", {
    name: "Second Example",
    email: `second.${runId}@example.invalid`,
    departmentId: dept.data.id,
  });
  assert.equal(second.status, 201);
  const firstUser = await auth.getUser(first.data.id),
    secondUser = await auth.getUser(second.data.id);
  let token = await tokenFor(firstUser);
  const otherToken = await tokenFor(secondUser);
  assert.equal((await call("employees", token)).status, 403);
  assert.equal(
    (await call("me", token, "PATCH", { role: "admin" })).status,
    400,
  );
  await auth.setCustomUserClaims(firstUser.uid, {
    role: "admin",
    accessLevel: 999,
    teamlyOrganizationId: "forged",
  });
  token = await tokenFor(firstUser);
  assert.equal((await call("employees", token)).status, 403);
  check("employee access and forged role claims cannot escalate privileges");
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    year = Number(date.slice(0, 4));
  const initialized = await call("leave/balances", admin, "POST", {
    employeeId: firstUser.uid,
    year,
  });
  assert.equal(initialized.status, 200);
  assert.equal(
    (
      await call(`leave/balances/${initialized.data.id}`, token, "PATCH", {
        leaves: [],
      })
    ).status,
    403,
  );
  const values = {
    leaveTypeCode: "PL",
    leaveStartDate: date,
    leaveEndDate: date,
    reason: "Fictional local emulator request.",
  };
  const simultaneous = await Promise.all([
    call("leave/requests", token, "POST", values),
    call("leave/requests", token, "POST", values),
  ]);
  assert.deepEqual(simultaneous.map((r) => r.status).sort(), [201, 409]);
  const leave = simultaneous.find((r) => r.status === 201).data;
  const balance = async () =>
    (await call(`leave/balances?year=${year}`, token)).data[0].leaves.find(
      (l) => l.leaveTypeCode === "PL",
    ).balance;
  assert.equal(await balance(), 17);
  check("concurrent overlapping submissions reserve paid leave only once");
  assert.equal(
    (await call(`leave/requests/${leave.id}`, otherToken)).status,
    403,
  );
  assert.equal(
    (await call(`leave/requests/${leave.id}/approve`, token, "POST", {}))
      .status,
    403,
  );
  const warnings = await call(
    `availability/conflicts?from=${date}&to=${date}&requestId=${leave.id}`,
    admin,
  );
  assert.ok(
    warnings.data.some(
      (r) => r.departmentId === dept.data.id && r.available === 1 && r.conflict,
    ),
  );
  check(
    "staffing preview includes proposed leave and protects request ownership",
  );
  const approvals = await Promise.all([
    call(`leave/requests/${leave.id}/approve`, admin, "POST", {}),
    call(`leave/requests/${leave.id}/approve`, admin, "POST", {}),
  ]);
  assert.deepEqual(
    approvals.map((r) => r.status).sort(),
    [200, 409],
    JSON.stringify(approvals.map((r) => r.error)) + " server=" + logs,
  );
  assert.equal(await balance(), 17);
  check("duplicate concurrent approvals cannot deduct twice");
  const calendar = await call(
    `availability?from=${date}&to=${date}&departmentId=${dept.data.id}`,
    otherToken,
  );
  assert.equal(calendar.data[0].available, 1);
  assert.equal(JSON.stringify(calendar).includes(values.reason), false);
  check("employee calendar exposes availability without private leave reasons");
  const cancels = await Promise.all([
    call(`leave/requests/${leave.id}/cancel`, token, "POST", {}),
    call(`leave/requests/${leave.id}/cancel`, token, "POST", {}),
  ]);
  assert.deepEqual(cancels.map((r) => r.status).sort(), [200, 409]);
  assert.equal(await balance(), 18);
  assert.equal(
    (await call(`leave/requests/${leave.id}`, token)).data.status,
    "CANCELLED",
  );
  check("duplicate cancellation refunds exactly once and retains history");
  const unpaid = await call("leave/requests", token, "POST", {
    ...values,
    leaveTypeCode: "LWP",
  });
  assert.equal(unpaid.status, 201);
  assert.equal(
    (
      await call(`leave/requests/${unpaid.data.id}/reject`, admin, "POST", {
        remarks: "Test rejection",
      })
    ).status,
    200,
  );
  assert.equal(await balance(), 18);
  check("unpaid rejection does not inflate paid balances");
  const outsider = await auth.createUser({
    email: `outside.${runId}@example.invalid`,
  });
  await db
    .collection("organizations")
    .doc(`outside-${runId}`)
    .set({ product: "Teamly" });
  await db
    .collection("users")
    .doc(outsider.uid)
    .set({ organizationId: `outside-${runId}` });
  await db
    .collection("organizations")
    .doc(`outside-${runId}`)
    .collection("employees")
    .doc(outsider.uid)
    .set({ active: true, role: "admin", name: "Outside" });
  const outsideToken = await tokenFor(outsider);
  assert.equal(
    (await call(`leave/requests/${leave.id}`, outsideToken)).status,
    404,
  );
  check("cross-organization resources are inaccessible");
  if (process.env.MONGODB_URI) {
    const form = new FormData();
    form.set("purpose", "documents");
    form.set(
      "file",
      new Blob(["%PDF-1.4\nlocal emulator fixture\n%%EOF\n"], {
        type: "application/pdf",
      }),
      "fixture.pdf",
    );
    assert.equal((await call("files", null, "POST", form)).status,401);
    const uploaded = await call("files", token, "POST", form);
    assert.equal(uploaded.status, 201);
    testGridfsIds.add(uploaded.data.gridfsId);
    assert.equal((await call(`files/${uploaded.data.id}?metadata=true`, outsideToken)).status,404);
    assert.equal(
      (await call(`files/${uploaded.data.id}?metadata=true`, otherToken))
        .status,
      403,
    );
    const download = await fetch(base + `files/${uploaded.data.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(download.status, 200);
    assert.ok((await download.text()).startsWith("%PDF-"));
    const invalid = new FormData();
    invalid.set("purpose", "documents");
    invalid.set(
      "file",
      new Blob(["not a PDF"], { type: "application/pdf" }),
      "invalid.pdf",
    );
    assert.equal((await call("files", token, "POST", invalid)).status, 400);
    assert.equal(uploaded.data.provider, "gridfs");
    assert.match(uploaded.data.gridfsId, /^[a-f0-9]{24}$/);
    const originalGridfsId = uploaded.data.gridfsId;
    const replacementForm = new FormData();
    replacementForm.set(
      "file",
      new Blob(["%PDF-1.4\nreplacement fixture\n%%EOF\n"], {
        type: "application/pdf",
      }),
      "replacement.pdf",
    );
    assert.equal(
      (
        await call(
          `files/${uploaded.data.id}`,
          otherToken,
          "PATCH",
          replacementForm,
        )
      ).status,
      403,
    );
    assert.equal(
      (await call(`files/${uploaded.data.id}`, otherToken, "DELETE")).status,
      403,
    );
    const replacement = await call(
      `files/${uploaded.data.id}`,
      token,
      "PATCH",
      replacementForm,
    );
    assert.equal(replacement.status, 200);
    testGridfsIds.add(replacement.data.gridfsId);
    assert.equal(replacement.data.id, uploaded.data.id);
    assert.notEqual(replacement.data.gridfsId, originalGridfsId);
    const storedParent = (
      await org.collection("employees").doc(firstUser.uid).get()
    ).data();
    assert.equal(
      storedParent.documentFiles[uploaded.data.id].gridfsId,
      replacement.data.gridfsId,
    );
    const storage = await mongoStorage();
    assert.equal(
      await storage.bucket
        .find({
          _id: (await import("mongodb")).ObjectId.createFromHexString(
            originalGridfsId,
          ),
        })
        .next(),
      null,
    );
    assert.equal(
      (await call(`files/${uploaded.data.id}`, token, "DELETE")).status,
      200,
    );
    check(
      "GridFS upload, streaming, replacement, ownership, validation and deletion work",
    );
  } else {
    console.log(
      "SKIP GridFS integration: configure MONGODB_URI to test file operations.",
    );
  }
  const notes = await call("notifications", token);
  assert.ok(notes.data.items.length > 0);
  assert.equal(
    (
      await call(`notifications/${notes.data.items[0].id}`, token, "PATCH", {
        read: true,
      })
    ).status,
    200,
  );
  check("in-app notifications can be read without push credentials");
  assert.equal(
    (await call(`departments/${dept.data.id}`, admin, "DELETE")).status,
    409,
  );
  assert.equal(
    (await call(`employees/${primary.uid}`, admin, "DELETE")).status,
    409,
  );
  assert.equal(
    (await call(`employees/${firstUser.uid}`, admin, "DELETE")).status,
    200,
  );
  assert.ok([401, 403].includes((await call("me", token)).status));
  check(
    "department archival and primary admin are protected; inactive employee sessions are denied",
  );
  const { initializeApp } = await import("firebase/app");
  const { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc } =
    await import("firebase/firestore");
  const client = initializeApp(
    {
      projectId: "demo-teamly",
      apiKey: "demo-key",
    },
    "rules-test",
  );
  const firestore = getFirestore(client);
  connectFirestoreEmulator(firestore, "127.0.0.1", 8080);
  await assert.rejects(getDoc(doc(firestore, "users", primary.uid)));
  await assert.rejects(
    setDoc(doc(firestore, "users", "forged"), {
      organizationId: "integration",
    }),
  );
  check("deployed emulator Firestore rules deny direct client access");
  await (await import("firebase/firestore")).terminate(firestore);
  await (await import("firebase/app")).deleteApp(client);
  console.log(
    `Integration verification completed: ${count} checks passed; Firebase used local emulators, file tests used configured MongoDB.`,
  );
} finally {
  server.kill();
  if (process.env.MONGODB_URI) {
    try {
      const storage = await mongoStorage();
      for (const id of testGridfsIds) {
        const objectId = (await import("mongodb")).ObjectId.createFromHexString(
          id,
        );
        const file = await storage.bucket
          .find({ _id: objectId, "metadata.organizationId": org.id })
          .next();
        if (file) await storage.bucket.delete(file._id);
      }
    } catch {
      console.error(
        "Test file cleanup pending; inspect only this test organization's cleanup records.",
      );
    }
    await closeMongoStorage();
  }
  await db.terminate();
  await (await import("firebase-admin/app")).deleteApp(app);
}
