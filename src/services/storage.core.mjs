// @ts-check
import { ObjectId } from "mongodb";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AppError, assert } from "../lib/domain.mjs";
import { authorizeFile, validateFile } from "../lib/storage/validation.mjs";

const timestamp = () => new Date().toISOString();
const resourceId = (value) => {
  assert(
    typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value),
    400,
    "VALIDATION_ERROR",
    "Invalid file or resource ID.",
  );
  return value;
};
const mongoId = (value) => {
  assert(
    typeof value === "string" && /^[a-f0-9]{24}$/.test(value),
    409,
    "FILE_MIGRATION_REQUIRED",
    "This file needs to be uploaded again to the current file store.",
  );
  return new ObjectId(value);
};
const result = (id, data) => ({
  ...data,
  id,
  _id: id,
  url: "/api/v1/files/" + id,
});
const storageError = (error) =>
  error instanceof AppError
    ? error
    : new AppError(
        503,
        "STORAGE_UNAVAILABLE",
        "File storage is temporarily unavailable. Retry the operation.",
      );
function fileRef(actor, id) {
  return actor.org.collection("files").doc(resourceId(id));
}
function cleanupRef(actor, id) {
  return actor.org.collection("fileCleanup").doc(id);
}
function relation(actor, meta) {
  if (meta.purpose === "branding")
    return { ref: actor.org, field: "logoFile", pointer: "logoFileId" };
  if (meta.purpose === "profile")
    return {
      ref: actor.org.collection("employees").doc(meta.ownerId),
      field: "profileFile",
      pointer: "profileFileId",
    };
  const requestId =
    meta.requestId ||
    meta.objectPath?.match(/\/leave-requests\/([^/]+)\//)?.[1];
  if (["attachments", "medical"].includes(meta.purpose) && requestId)
    return {
      ref: actor.org.collection("leaveRequests").doc(requestId),
      field: "attachmentFiles",
    };
  return {
    ref: actor.org.collection("employees").doc(meta.ownerId),
    field: "documentFiles",
  };
}
function updateParent(tx, parent, association, logicalId, meta, mode) {
  if (!parent.exists) return;
  const summary = {
    id: logicalId,
    gridfsId: meta.gridfsId,
    name: meta.name,
    contentType: meta.contentType,
    size: meta.size,
    purpose: meta.purpose,
  };
  if (association.pointer) {
    if (mode !== "create" && parent.data()[association.pointer] !== logicalId)
      return;
    tx.update(association.ref, {
      [association.pointer]: mode === "delete" ? null : logicalId,
      [association.field]: mode === "delete" ? null : summary,
    });
  } else {
    const map = { ...(parent.data()[association.field] || {}) };
    if (mode === "delete") delete map[logicalId];
    else map[logicalId] = summary;
    tx.update(association.ref, { [association.field]: map });
  }
}
function queue(meta, logicalId, reason, delayed = false) {
  return {
    organizationId: meta.organizationId,
    logicalFileId: logicalId,
    gridfsId: meta.gridfsId,
    reason,
    createdAt: timestamp(),
    notBefore: new Date(Date.now() + (delayed ? 3600000 : 0)).toISOString(),
  };
}
async function getRecord(actor, id, tx) {
  const ref = fileRef(actor, id),
    snap = tx ? await tx.get(ref) : await ref.get();
  assert(snap.exists, 404, "NOT_FOUND", "File not found.");
  return { ref, snap, meta: snap.data() };
}
async function writeBinary(handle, file, meta, logicalId, maxBytes) {
  const target = handle.bucket.openUploadStreamWithId(
    mongoId(meta.gridfsId),
    meta.name,
    {
      metadata: {
        organizationId: meta.organizationId,
        ownerId: meta.ownerId,
        purpose: meta.purpose,
        logicalFileId: logicalId,
        contentType: meta.contentType,
      },
    },
  );
  let count = 0;
  const cap = new Transform({
    transform(chunk, encoding, callback) {
      count += chunk.length;
      callback(
        count > maxBytes
          ? new AppError(
              413,
              "PAYLOAD_TOO_LARGE",
              "File exceeds its category limit.",
            )
          : null,
        chunk,
      );
    },
    flush(callback) {
      callback(
        count === meta.size
          ? null
          : new AppError(
              400,
              "INVALID_FILE",
              "File size does not match its content.",
            ),
      );
    },
  });
  try {
    await pipeline(Readable.fromWeb(file.stream()), cap, target);
  } catch (error) {
    await target.abort().catch(() => {});
    throw error;
  }
}
async function removeBinary(handle, job) {
  const objectId = mongoId(job.gridfsId);
  const existing = await handle.bucket.find({ _id: objectId }).next();
  assert(
    !existing ||
      (existing.metadata?.organizationId === job.organizationId &&
        existing.metadata?.logicalFileId === job.logicalFileId),
    409,
    "FILE_METADATA_CONFLICT",
    "File ownership metadata does not match.",
  );
  try {
    await handle.bucket.delete(objectId);
  } catch (error) {
    // A failed/interrupted upload can have chunks without its final files document.
    if (await handle.bucket.find({ _id: objectId }).next()) throw error;
    await handle.db
      .collection(handle.bucketName + ".chunks")
      .deleteMany({ files_id: objectId });
  }
}
export function createStorageService(getStorage) {
  async function cleanupOne(actor, job, ignoreDelay = false) {
    if (!ignoreDelay && job.notBefore > timestamp()) return false;
    const ref = fileRef(actor, job.logicalFileId);
    const claimed = await actor.db.runTransaction(async (tx) => {
      const marker = cleanupRef(actor, job.gridfsId);
      const [current, pending] = await Promise.all([
        tx.get(ref),
        tx.get(marker),
      ]);
      if (!pending.exists) return false;
      assert(
        pending.data().organizationId === actor.organizationId &&
          pending.data().logicalFileId === job.logicalFileId,
        409,
        "FILE_METADATA_CONFLICT",
        "Cleanup ownership does not match.",
      );
      if (current.exists && current.data().gridfsId === job.gridfsId) {
        if (current.data().state === "ready") {
          tx.delete(marker);
          return false;
        }
        if (current.data().state === "uploading") {
          if (Date.parse(current.data().createdAt) + 3600000 > Date.now())
            return false;
          tx.update(ref, { state: "failed" });
        }
      }
      tx.update(marker, { state: "cleaning" });
      return true;
    });
    if (!claimed) return false;
    await removeBinary(await getStorage(), job);
    await actor.db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      if (
        current.exists &&
        current.data().gridfsId === job.gridfsId &&
        ["deleting", "failed"].includes(current.data().state)
      )
        tx.delete(ref);
      tx.delete(cleanupRef(actor, job.gridfsId));
    });
    return true;
  }
  async function compensate(actor, logicalId, meta) {
    try {
      const ref = fileRef(actor, logicalId);
      const committed = await actor.db.runTransaction(async (tx) => {
        const [snap, marker] = await Promise.all([
          tx.get(ref),
          tx.get(cleanupRef(actor, meta.gridfsId)),
        ]);
        if (
          snap.exists &&
          snap.data().gridfsId === meta.gridfsId &&
          snap.data().state === "ready"
        )
          return true;
        if (
          snap.exists &&
          snap.data().gridfsId === meta.gridfsId &&
          snap.data().state === "uploading"
        )
          tx.update(ref, { state: "failed" });
        if (!marker.exists)
          tx.set(
            cleanupRef(actor, meta.gridfsId),
            queue(meta, logicalId, "upload-failed"),
          );
        return false;
      });
      if (committed) return true; // Commit succeeded despite an ambiguous network acknowledgement.
      await cleanupOne(actor, queue(meta, logicalId, "upload-failed"), true);
    } catch {
      /* Durable marker survives; never delete bytes if Firestore cannot confirm their state. */
    }
    return false;
  }
  async function uploadFile(actor, form) {
    const purpose = form.get("purpose"),
      file = form.get("file");
    const validated = await validateFile(file, purpose);
    const logicalId = new ObjectId().toHexString();
    let ownerId = actor.uid,
      requestId = null,
      path;
    if (purpose === "branding") {
      assert(
        actor.role === "admin",
        403,
        "FORBIDDEN",
        "Only administrators can change organization logos.",
      );
      path = "branding/" + logicalId;
    } else if (["attachments", "medical"].includes(purpose)) {
      requestId = resourceId(form.get("requestId"));
      const request = await actor.org
        .collection("leaveRequests")
        .doc(requestId)
        .get();
      assert(request.exists, 404, "NOT_FOUND", "Leave request not found.");
      assert(
        actor.role === "admin" || request.data().employeeId === actor.uid,
        403,
        "FORBIDDEN",
        "Request belongs to another employee.",
      );
      ownerId = request.data().employeeId;
      path = "leave-requests/" + requestId + "/attachments/" + logicalId;
    } else {
      ownerId = resourceId(form.get("employeeId") || actor.uid);
      assert(
        ownerId === actor.uid || actor.role === "admin",
        403,
        "FORBIDDEN",
        "Employee belongs to another account.",
      );
      assert(
        (await actor.org.collection("employees").doc(ownerId).get()).exists,
        404,
        "NOT_FOUND",
        "Employee not found.",
      );
      path = "employees/" + ownerId + "/" + purpose + "/" + logicalId;
    }
    const { maxBytes, ...details } = validated;
    const meta = {
      ...details,
      organizationId: actor.organizationId,
      ownerId,
      purpose,
      requestId,
      provider: "gridfs",
      gridfsId: logicalId,
      objectPath: "organizations/" + actor.organizationId + "/" + path,
      revision: 0,
      state: "uploading",
      createdAt: timestamp(),
      updatedAt: timestamp(),
    };
    const ref = fileRef(actor, logicalId);
    await actor.db.runTransaction(async (tx) => {
      tx.create(ref, meta);
      tx.create(
        cleanupRef(actor, meta.gridfsId),
        queue(meta, logicalId, "upload-incomplete", true),
      );
    });
    try {
      await writeBinary(await getStorage(), file, meta, logicalId, maxBytes);
      const association = relation(actor, meta);
      await actor.db.runTransaction(async (tx) => {
        const [pending, parent, marker] = await Promise.all([
          tx.get(ref),
          tx.get(association.ref),
          tx.get(cleanupRef(actor, meta.gridfsId)),
        ]);
        assert(
          marker.exists && marker.data().state !== "cleaning",
          409,
          "FILE_CONFLICT",
          "Upload was claimed for cleanup. Retry the upload.",
        );
        assert(
          pending.data()?.state === "uploading",
          409,
          "FILE_CONFLICT",
          "Upload is no longer pending.",
        );
        assert(
          parent.exists,
          409,
          "FILE_CONFLICT",
          "The associated record is no longer available.",
        );
        tx.update(ref, { state: "ready" });
        updateParent(tx, parent, association, logicalId, meta, "create");
        tx.delete(cleanupRef(actor, meta.gridfsId));
      });
      return result(logicalId, { ...meta, state: "ready" });
    } catch (error) {
      if (await compensate(actor, logicalId, meta))
        return result(logicalId, { ...meta, state: "ready" });
      throw storageError(error);
    }
  }
  async function getFileMetadata(actor, logicalId) {
    const { meta } = await getRecord(actor, logicalId);
    authorizeFile(actor, meta);
    assert(
      !meta.state || meta.state === "ready",
      404,
      "NOT_FOUND",
      "File is not available.",
    );
    return result(logicalId, {
      ...meta,
      ...(!meta.gridfsId && { migrationRequired: true }),
    });
  }
  async function readFile(actor, logicalId, metadataOnly = false) {
    const meta = await getFileMetadata(actor, logicalId);
    if (metadataOnly) return meta;
    const objectId = mongoId(meta.gridfsId);
    try {
      const { bucket } = await getStorage();
      const stored = await bucket
        .find({
          _id: objectId,
          "metadata.organizationId": actor.organizationId,
          "metadata.logicalFileId": logicalId,
        })
        .next();
      assert(stored, 404, "NOT_FOUND", "File content not found.");
      assert(
        stored.length === meta.size &&
          stored.metadata.contentType === meta.contentType,
        409,
        "FILE_METADATA_CONFLICT",
        "File metadata does not match.",
      );
      const source = bucket.openDownloadStream(objectId);
      const iterator = source[Symbol.asyncIterator]();
      const body = new ReadableStream({
        async pull(controller) {
          try {
            const part = await iterator.next();
            if (part.done) controller.close();
            else controller.enqueue(new Uint8Array(part.value));
          } catch {
            controller.error(
              new Error("File download was interrupted. Please retry."),
            );
            source.destroy();
          }
        },
        async cancel() {
          source.destroy();
          try {
            await iterator.return?.();
          } catch {}
        },
      });
      return new Response(body, {
        headers: {
          "Content-Type": meta.contentType,
          "Content-Length": String(meta.size),
          "Content-Disposition": 'attachment; filename="' + meta.name + '"',
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
          Vary: "Authorization",
        },
      });
    } catch (error) {
      throw storageError(error);
    }
  }
  async function replaceFile(actor, logicalId, form) {
    const { meta: previous } = await getRecord(actor, logicalId);
    authorizeFile(actor, previous, true);
    assert(
      !previous.state || previous.state === "ready",
      409,
      "FILE_CONFLICT",
      "File is not ready for replacement.",
    );
    const file = form.get("file"),
      { maxBytes, ...details } = await validateFile(file, previous.purpose);
    const meta = {
      ...previous,
      ...details,
      provider: "gridfs",
      state: "ready",
      gridfsId: new ObjectId().toHexString(),
      revision: (previous.revision || 0) + 1,
      updatedAt: timestamp(),
    };
    await cleanupRef(actor, meta.gridfsId).create(
      queue(meta, logicalId, "replacement-incomplete", true),
    );
    try {
      await writeBinary(await getStorage(), file, meta, logicalId, maxBytes);
      const association = relation(actor, meta);
      await actor.db.runTransaction(async (tx) => {
        const [current, parent, marker] = await Promise.all([
          tx.get(fileRef(actor, logicalId)),
          tx.get(association.ref),
          tx.get(cleanupRef(actor, meta.gridfsId)),
        ]);
        assert(
          marker.exists && marker.data().state !== "cleaning",
          409,
          "FILE_CONFLICT",
          "Replacement was claimed for cleanup. Retry the upload.",
        );
        assert(
          current.exists &&
            current.data().gridfsId === previous.gridfsId &&
            (current.data().revision || 0) === (previous.revision || 0) &&
            (!current.data().state || current.data().state === "ready"),
          409,
          "FILE_CONFLICT",
          "File was changed by another operation. Refresh and retry.",
        );
        tx.set(fileRef(actor, logicalId), meta);
        updateParent(tx, parent, association, logicalId, meta, "replace");
        if (previous.gridfsId)
          tx.set(
            cleanupRef(actor, previous.gridfsId),
            queue(previous, logicalId, "replaced"),
          );
        tx.delete(cleanupRef(actor, meta.gridfsId));
      });
    } catch (error) {
      if (!(await compensate(actor, logicalId, meta)))
        throw storageError(error);
    }
    let cleanupPending = false;
    if (previous.gridfsId) {
      try {
        await cleanupOne(actor, queue(previous, logicalId, "replaced"), true);
      } catch {
        cleanupPending = true;
      }
    }
    return { ...result(logicalId, meta), cleanupPending };
  }
  async function deleteFile(actor, logicalId) {
    const meta = await actor.db.runTransaction(async (tx) => {
      const current = await getRecord(actor, logicalId, tx);
      const meta = current.meta;
      authorizeFile(actor, meta, true);
      assert(
        meta.state !== "uploading",
        409,
        "FILE_CONFLICT",
        "Upload is still in progress.",
      );
      const association = relation(actor, meta),
        parent = await tx.get(association.ref);
      updateParent(tx, parent, association, logicalId, meta, "delete");
      if (!meta.gridfsId) {
        tx.delete(current.ref);
        return meta;
      }
      tx.update(current.ref, {
        state: "deleting",
        updatedAt: timestamp(),
        revision: (meta.revision || 0) + 1,
      });
      tx.set(
        cleanupRef(actor, meta.gridfsId),
        queue(meta, logicalId, "deleted"),
      );
      return meta;
    });
    let cleanupPending = false;
    if (meta.gridfsId) {
      try {
        await cleanupOne(actor, queue(meta, logicalId, "deleted"), true);
      } catch {
        cleanupPending = true;
      }
    }
    return { id: logicalId, deleted: true, cleanupPending };
  }
  async function cleanupFiles(actor, apply = false) {
    const jobs = await actor.org.collection("fileCleanup").limit(100).get();
    const summary = {
      inspected: jobs.size,
      eligible: 0,
      removed: 0,
      pending: 0,
      dryRun: !apply,
    };
    for (const snap of jobs.docs) {
      const job = snap.data();
      if (job.notBefore > timestamp()) continue;
      summary.eligible++;
      if (apply) {
        try {
          if (await cleanupOne(actor, job)) summary.removed++;
        } catch {
          summary.pending++;
        }
      }
    }
    return summary;
  }
  return {
    uploadFile,
    getFileMetadata,
    readFile,
    replaceFile,
    deleteFile,
    cleanupFiles,
  };
}
