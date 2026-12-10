// @ts-check
import { AppError, assert } from "../domain.mjs";
const MiB = 1024 * 1024;
const variables = {
  profile: ["TEAMLY_PROFILE_MAX_BYTES", 2 * MiB],
  branding: ["TEAMLY_LOGO_MAX_BYTES", 2 * MiB],
  attachments: ["TEAMLY_ATTACHMENT_MAX_BYTES", 5 * MiB],
  documents: ["TEAMLY_DOCUMENT_MAX_BYTES", 5 * MiB],
};
export function fileLimits(env = process.env) {
  /** @type {Record<string, number>} */
  const limits = {};
  for (const [purpose, [variable, fallback]] of Object.entries(variables)) {
    const raw = env[variable];
    const amount = Number(raw || fallback);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 25 * MiB)
      throw new AppError(
        503,
        "STORAGE_CONFIGURATION",
        variable + " must be a positive byte count up to 25 MiB.",
      );
    limits[purpose] = amount;
  }
  limits.medical = limits.attachments;
  return limits;
}
export const maxMultipartBytes = () =>
  Math.max(...Object.values(fileLimits())) + 65536;
const types = {
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
};
export function sanitizeFilename(value) {
  return String(value || "")
    .split(/[\\/]/)
    .pop()
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/^[. ]+/, "")
    .slice(-120);
}
export async function validateFile(file, purpose, env = process.env) {
  const limits = fileLimits(env);
  assert(
    Object.hasOwn(limits, purpose),
    400,
    "INVALID_FILE",
    "Unknown file purpose.",
  );
  assert(
    file &&
      typeof file.stream === "function" &&
      Number.isSafeInteger(file.size) &&
      file.size > 0,
    400,
    "INVALID_FILE",
    "Choose a nonempty file.",
  );
  assert(
    file.size <= limits[purpose],
    413,
    "PAYLOAD_TOO_LARGE",
    "File exceeds the configured size limit for this category.",
  );
  const name = sanitizeFilename(file.name);
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  const contentType = String(file.type || "").toLowerCase();
  assert(
    Object.hasOwn(types, contentType) && types[contentType].includes(extension),
    400,
    "INVALID_FILE",
    "Filename extension and MIME type must agree (PNG, JPEG, WebP or PDF).",
  );
  assert(
    !["profile", "branding"].includes(purpose) ||
      contentType.startsWith("image/"),
    400,
    "INVALID_FILE",
    "Profile pictures and logos must be images.",
  );
  const head = Buffer.from(await file.slice(0, 32).arrayBuffer());
  const tail = Buffer.from(
    await file.slice(Math.max(0, file.size - 1024)).arrayBuffer(),
  );
  const valid =
    contentType === "image/png"
      ? file.size >= 45 &&
        head
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
        head.toString("ascii", 12, 16) === "IHDR" &&
        head.readUInt32BE(16) > 0 &&
        head.readUInt32BE(20) > 0 &&
        tail.toString("ascii", tail.length - 8, tail.length - 4) === "IEND"
      : contentType === "image/jpeg"
        ? file.size >= 4 &&
          head[0] === 255 &&
          head[1] === 216 &&
          head[2] === 255 &&
          tail[tail.length - 2] === 255 &&
          tail[tail.length - 1] === 217
        : contentType === "image/webp"
          ? file.size >= 20 &&
            head.toString("ascii", 0, 4) === "RIFF" &&
            head.readUInt32LE(4) === file.size - 8 &&
            head.toString("ascii", 8, 12) === "WEBP" &&
            ["VP8 ", "VP8L", "VP8X"].includes(head.toString("ascii", 12, 16))
          : contentType === "application/pdf"
            ? /^%PDF-(1\.[0-9]|2\.0)/.test(head.toString("ascii")) &&
              /%%EOF\s*$/.test(tail.toString("ascii"))
            : false;
  assert(
    valid,
    400,
    "INVALID_FILE",
    "File content does not match its declared format.",
  );
  return { name, contentType, size: file.size, maxBytes: limits[purpose] };
}
export function authorizeFile(actor, file, write = false) {
  assert(
    file.organizationId === actor.organizationId,
    403,
    "FORBIDDEN",
    "Organization mismatch.",
  );
  if (file.purpose === "branding")
    assert(
      !write || actor.role === "admin",
      403,
      "FORBIDDEN",
      "Only administrators can change organization logos.",
    );
  else
    assert(
      actor.role === "admin" || file.ownerId === actor.uid,
      403,
      "FORBIDDEN",
      "You do not have access to this file.",
    );
}
