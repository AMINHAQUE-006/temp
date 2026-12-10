import test from "node:test";
import assert from "node:assert/strict";
import { Writable, Readable } from "node:stream";
import { createStorageService } from "../src/services/storage.core.mjs";
import {
  authorizeFile,
  fileLimits,
  validateFile,
} from "../src/lib/storage/validation.mjs";
import { mongoConfig } from "../src/lib/storage/mongodb.mjs";

const pdf = (text) =>
  new File(["%PDF-1.4\n" + text + "\n%%EOF\n"], "record.pdf", {
    type: "application/pdf",
  });
const pngBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
const png = () => new File([pngBytes], "photo.png", { type: "image/png" });
function form(file, purpose = "documents") {
  const form = new FormData();
  form.set("file", file);
  form.set("purpose", purpose);
  return form;
}
function fixture() {
  const records = new Map(),
    blobs = new Map();
  let lock = Promise.resolve();
  const db = {
    failPublish: false,
    ambiguousPublish: false,
    runTransaction(fn) {
      const attempt = lock.then(async () => {
        const writes = [];
        const tx = {
          get: (ref) => ref.get(),
          create: (ref, data) => writes.push(["create", ref, data]),
          set: (ref, data) => writes.push(["set", ref, data]),
          update: (ref, data) => writes.push(["update", ref, data]),
          delete: (ref) => writes.push(["delete", ref]),
        };
        const value = await fn(tx);
        const publishing = writes.some(
          ([kind, ref, data]) =>
            ref.path.includes("/files/") && data?.state === "ready",
        );
        if (publishing && db.failPublish) {
          db.failPublish = false;
          throw new Error("simulated Firestore outage");
        }
        for (const [kind, ref, data] of writes) {
          if (kind === "delete") records.delete(ref.path);
          else {
            if (kind === "create") assert.ok(!records.has(ref.path));
            records.set(
              ref.path,
              structuredClone(
                kind === "update"
                  ? { ...records.get(ref.path), ...data }
                  : data,
              ),
            );
          }
        }
        if (publishing && db.ambiguousPublish) {
          db.ambiguousPublish = false;
          throw new Error("simulated lost acknowledgement");
        }
        return value;
      });
      lock = attempt.catch(() => {});
      return attempt;
    },
  };
  const doc = (path) => ({
    path,
    id: path.split("/").pop(),
    collection: (name) => collection(path + "/" + name),
    async get() {
      const value = records.get(path);
      return {
        exists: value !== undefined,
        data: () => structuredClone(value),
      };
    },
    async create(data) {
      assert.ok(!records.has(path));
      records.set(path, structuredClone(data));
    },
    async set(data) {
      records.set(path, structuredClone(data));
    },
    async update(data) {
      records.set(path, { ...records.get(path), ...structuredClone(data) });
    },
    async delete() {
      records.delete(path);
    },
  });
  const collection = (path) => ({
    doc: (id) => doc(path + "/" + id),
    limit: () => collection(path),
    async get() {
      const docs = [...records]
        .filter(
          ([key]) =>
            key.startsWith(path + "/") &&
            !key.slice(path.length + 1).includes("/"),
        )
        .map(([key, data]) => ({
          id: key.split("/").pop(),
          data: () => structuredClone(data),
        }));
      return { docs, size: docs.length };
    },
  });
  const handle = {
    bucketName: "test_files",
    db: { collection: () => ({ deleteMany: async () => {} }) },
    failDelete: false,
    bucket: {
      openUploadStreamWithId(id, name, options) {
        const chunks = [];
        const stream = new Writable({
          write(chunk, encoding, done) {
            chunks.push(Buffer.from(chunk));
            done();
          },
          final(done) {
            const bytes = Buffer.concat(chunks);
            blobs.set(id.toHexString(), {
              _id: id,
              filename: name,
              length: bytes.length,
              metadata: options.metadata,
              bytes,
            });
            done();
          },
        });
        stream.abort = async () => {
          blobs.delete(id.toHexString());
        };
        return stream;
      },
      find(query) {
        return {
          next: async () => {
            const row = blobs.get(query._id.toHexString());
            return row &&
              Object.entries(query).every(
                ([key, value]) =>
                  key === "_id" ||
                  row.metadata[key.replace("metadata.", "")] === value,
              )
              ? row
              : null;
          },
        };
      },
      openDownloadStream(id) {
        return Readable.from([blobs.get(id.toHexString()).bytes]);
      },
      async delete(id) {
        if (handle.failDelete) throw new Error("simulated Mongo outage");
        blobs.delete(id.toHexString());
      },
    },
  };
  const org = doc("organizations/a");
  records.set(org.path, { product: "Teamly" });
  records.set(org.collection("employees").doc("employee").path, {
    name: "Example",
    active: true,
  });
  records.set(org.collection("leaveRequests").doc("request").path, {
    employeeId: "employee",
  });
  const actor = {
    uid: "employee",
    role: "employee",
    organizationId: "a",
    org,
    db,
  };
  return {
    actor,
    records,
    blobs,
    handle,
    service: createStorageService(async () => handle),
  };
}

test("category limits and Mongo configuration are independent of Firebase credentials", () => {
  assert.deepEqual(fileLimits({}), {
    profile: 2097152,
    branding: 2097152,
    attachments: 5242880,
    documents: 5242880,
    medical: 5242880,
  });
  assert.equal(fileLimits({ TEAMLY_PROFILE_MAX_BYTES: "1024" }).profile, 1024);
  assert.throws(() => fileLimits({ TEAMLY_PROFILE_MAX_BYTES: "invalid" }));
  assert.throws(() => mongoConfig({}));
  assert.equal(
    mongoConfig({ MONGODB_URI: "mongodb://localhost:27017" }).databaseName,
    "teamly",
  );
  assert.throws(() =>
    mongoConfig({
      MONGODB_URI: "mongodb://localhost:27017",
      MONGODB_DB_NAME: "bad/name",
    }),
  );
});
test("content, extension, MIME and category validation reject disguised uploads", async () => {
  await assert.rejects(validateFile(new File([pngBytes], "photo.png", {type:"constructor"}), "profile"), {status:400});
  await validateFile(png(), "profile");
  await validateFile(pdf("fixture"), "medical");
  await assert.rejects(
    validateFile(
      new File(["%PDF-1.4\n%%EOF"], "fake.png", { type: "application/pdf" }),
      "documents",
    ),
  );
  await assert.rejects(
    validateFile(
      new File(["not a PDF"], "fake.pdf", { type: "application/pdf" }),
      "documents",
    ),
  );
  await assert.rejects(validateFile(pdf("valid"), "profile"));
  await assert.rejects(
    validateFile(
      new File([pngBytes], "photo.png", { type: "image/png" }),
      "profile",
      { TEAMLY_PROFILE_MAX_BYTES: "10" },
    ),
    { status: 413 },
  );
});
test("read and write permissions isolate organizations, owners and logos", () => {
  const file = { organizationId: "a", ownerId: "owner", purpose: "documents" };
  assert.throws(
    () =>
      authorizeFile({ organizationId: "b", uid: "owner", role: "admin" }, file),
    { status: 403 },
  );
  assert.throws(
    () =>
      authorizeFile(
        { organizationId: "a", uid: "other", role: "employee" },
        file,
      ),
    { status: 403 },
  );
  authorizeFile(
    { organizationId: "a", uid: "other", role: "employee" },
    { ...file, purpose: "branding" },
  );
  assert.throws(
    () =>
      authorizeFile(
        { organizationId: "a", uid: "owner", role: "employee" },
        { ...file, purpose: "branding" },
        true,
      ),
    { status: 403 },
  );
});
test("upload, stream, replace and delete keep stable URLs and Firestore references", async () => {
  const { service, actor, blobs, records } = fixture();
  const first = await service.uploadFile(actor, form(pdf("first")));
  assert.equal(blobs.size, 1);
  assert.match(first.gridfsId, /^[a-f0-9]{24}$/);
  assert.equal(
    await (await service.readFile(actor, first.id)).text(),
    "%PDF-1.4\nfirst\n%%EOF\n",
  );
  const replacement = await service.replaceFile(
    actor,
    first.id,
    form(pdf("second")),
  );
  assert.equal(replacement.id, first.id);
  assert.notEqual(replacement.gridfsId, first.gridfsId);
  assert.equal(blobs.size, 1);
  assert.equal(
    records.get("organizations/a/employees/employee").documentFiles[first.id]
      .gridfsId,
    replacement.gridfsId,
  );
  await service.deleteFile(actor, first.id);
  assert.equal(blobs.size, 0);
  assert.deepEqual(
    records.get("organizations/a/employees/employee").documentFiles,
    {},
  );
  await assert.rejects(service.readFile(actor, first.id), { status: 404 });
});
test("profile, logo and medical attachment references are recorded and cleared", async () => {
  const { service, actor, records } = fixture();
  const profile = await service.uploadFile(actor, form(png(), "profile"));
  assert.equal(
    records.get("organizations/a/employees/employee").profileFile.gridfsId,
    profile.gridfsId,
  );
  await service.deleteFile(actor, profile.id);
  assert.equal(
    records.get("organizations/a/employees/employee").profileFileId,
    null,
  );
  const admin = { ...actor, role: "admin" };
  const logo = await service.uploadFile(admin, form(png(), "branding"));
  await assert.rejects(service.replaceFile(actor, logo.id, form(png())), {
    status: 403,
  });
  await service.deleteFile(admin, logo.id);
  assert.equal(records.get("organizations/a").logoFileId, null);
  const data = form(pdf("medical"), "medical");
  data.set("requestId", "request");
  const medical = await service.uploadFile(actor, data);
  assert.equal(
    records.get("organizations/a/leaveRequests/request").attachmentFiles[
      medical.id
    ].gridfsId,
    medical.gridfsId,
  );
  await service.deleteFile(actor, medical.id);
  assert.deepEqual(
    records.get("organizations/a/leaveRequests/request").attachmentFiles,
    {},
  );
});
test("failed publication compensates uploaded bytes without leaving parent references", async () => {
  const { service, actor, db, blobs, records } = (() => {
    const f = fixture();
    return { ...f, db: f.actor.db };
  })();
  db.failPublish = true;
  await assert.rejects(service.uploadFile(actor, form(pdf("failure"))), {
    status: 503,
  });
  assert.equal(blobs.size, 0);
  assert.equal(
    records.get("organizations/a/employees/employee").documentFiles,
    undefined,
  );
  assert.equal(
    [...records.keys()].filter((k) => k.includes("/fileCleanup/")).length,
    0,
  );
});
test("failed replacement preserves the old file and associated reference", async () => {
  const { service, actor, blobs, records } = fixture();
  const first = await service.uploadFile(actor, form(pdf("original")));
  actor.db.failPublish = true;
  await assert.rejects(
    service.replaceFile(actor, first.id, form(pdf("failure"))),
    { status: 503 },
  );
  assert.equal(blobs.size, 1);
  assert.ok(blobs.has(first.gridfsId));
  assert.equal(
    records.get("organizations/a/employees/employee").documentFiles[first.id]
      .gridfsId,
    first.gridfsId,
  );
});
test("lost Firestore commit acknowledgements never delete committed GridFS bytes", async () => {
  const { service, actor, blobs } = fixture();
  actor.db.ambiguousPublish = true;
  const file = await service.uploadFile(actor, form(pdf("committed")));
  assert.ok(blobs.has(file.gridfsId));
  assert.equal(file.state, "ready");
});
test("failed physical deletion unlinks references atomically and remains retryable", async () => {
  const { service, actor, handle, records, blobs } = fixture();
  const file = await service.uploadFile(actor, form(pdf("delete")));
  handle.failDelete = true;
  const deleted = await service.deleteFile(actor, file.id);
  assert.equal(deleted.cleanupPending, true);
  assert.deepEqual(
    records.get("organizations/a/employees/employee").documentFiles,
    {},
  );
  await assert.rejects(service.readFile(actor, file.id), { status: 404 });
  assert.equal(blobs.size, 1);
  handle.failDelete = false;
  await service.deleteFile(actor, file.id);
  assert.equal(blobs.size, 0);
});
test("concurrent replacements cannot overwrite another completed version", async () => {
  const { service, actor, blobs } = fixture();
  const file = await service.uploadFile(actor, form(pdf("original")));
  const attempts = await Promise.allSettled([
    service.replaceFile(actor, file.id, form(pdf("one"))),
    service.replaceFile(actor, file.id, form(pdf("two"))),
  ]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    attempts.find((r) => r.status === "rejected").reason.status,
    409,
  );
  assert.equal(blobs.size, 1);
});
test("cleanup dry runs and stale markers never delete active file content", async () => {
  const { service, actor, blobs } = fixture();
  const file = await service.uploadFile(actor, form(pdf("keep")));
  await actor.org
    .collection("fileCleanup")
    .doc(file.gridfsId)
    .set({
      logicalFileId: file.id,
      gridfsId: file.gridfsId,
      organizationId: "a",
      notBefore: "2000-01-01",
    });
  assert.equal((await service.cleanupFiles(actor)).dryRun, true);
  assert.equal(blobs.size, 1);
  await service.cleanupFiles(actor, true);
  assert.equal(blobs.size, 1);
});

test("cleanup claims cannot be revived by a late replacement publication", async () => {
  const { service, actor, handle, records, blobs } = fixture();
  const file = await service.uploadFile(actor, form(pdf("original")));
  const upload = handle.bucket.openUploadStreamWithId;
  handle.bucket.openUploadStreamWithId = (id, ...args) => {
    const stream = upload(id, ...args);
    stream.on("finish", () => {
      const key = "organizations/a/fileCleanup/" + id.toHexString();
      records.set(key, { ...records.get(key), state: "cleaning" });
    });
    return stream;
  };
  await assert.rejects(service.replaceFile(actor, file.id, form(pdf("late"))), {
    status: 409,
  });
  assert.equal(blobs.size, 1);
  assert.ok(blobs.has(file.gridfsId));
  assert.equal(
    records.get("organizations/a/employees/employee").documentFiles[file.id]
      .gridfsId,
    file.gridfsId,
  );
});
test("legacy logical file URLs can be replaced without accessing the old provider", async () => {
  const { service, actor, records, blobs } = fixture();
  records.set("organizations/a/files/legacy-id", {
    organizationId: "a",
    ownerId: "employee",
    purpose: "profile",
    name: "old.png",
    contentType: "image/png",
    size: pngBytes.length,
    createdAt: "2026-01-01",
  });
  records.get("organizations/a/employees/employee").profileFileId = "legacy-id";
  const file = await service.replaceFile(actor, "legacy-id", form(png()));
  assert.equal(file.id, "legacy-id");
  assert.equal(file.provider, "gridfs");
  assert.equal(blobs.size, 1);
  assert.equal(
    records.get("organizations/a/employees/employee").profileFile.gridfsId,
    file.gridfsId,
  );
});
