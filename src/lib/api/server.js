import "server-only";
import { adminAuth, database } from "@/firebase/server";
import { AppError, assert, assertMembership } from "@/lib/domain.mjs";

export async function authenticate(request) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/)?.[1];
  assert(token, 401, "UNAUTHENTICATED", "Sign in to continue.");
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (error.code?.startsWith("auth/"))
      throw new AppError(
        401,
        "UNAUTHENTICATED",
        "Your session expired. Sign in again.",
      );
    throw error;
  }
  const db = database();
  const membership = (
    await db.collection("users").doc(decoded.uid).get()
  ).data();
  assert(
    membership?.organizationId,
    403,
    "FORBIDDEN",
    "No Teamly membership. Contact your administrator.",
  );
  const org = db.collection("organizations").doc(membership.organizationId);
  const employee = (
    await org.collection("employees").doc(decoded.uid).get()
  ).data();
  assertMembership(membership, employee, membership.organizationId);
  assert(
    (await org.get()).data()?.product === "Teamly",
    403,
    "FORBIDDEN",
    "Organization is not initialized.",
  );
  return {
    uid: decoded.uid,
    ...employee,
    organizationId: membership.organizationId,
    org,
    db,
  };
}
export const requireAdmin = (actor) =>
  assert(
    actor.role === "admin",
    403,
    "FORBIDDEN",
    "Administrator access required.",
  );
export function id(value) {
  assert(
    typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value),
    400,
    "VALIDATION_ERROR",
    "Invalid resource identifier.",
  );
  return value;
}
export async function body(request, schema) {
  assert(
    Number(request.headers.get("content-length") || 0) <= 32768,
    413,
    "PAYLOAD_TOO_LARGE",
    "Request body is too large.",
  );
  let value;
  try {
    const text = await request.text();
    assert(
      text.length <= 32768,
      413,
      "PAYLOAD_TOO_LARGE",
      "Request body is too large.",
    );
    value = JSON.parse(text);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "VALIDATION_ERROR", "Invalid JSON body.");
  }
  const parsed = schema.safeParse(value);
  assert(
    parsed.success,
    400,
    "VALIDATION_ERROR",
    parsed.error?.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ") || "Invalid input.",
  );
  return parsed.data;
}
export const serialize = (doc) => ({ ...doc.data(), id: doc.id, _id: doc.id });
export async function list(collection) {
  const result = await collection.limit(5001).get();
  assert(
    result.size <= 5000,
    409,
    "MVP_CAPACITY",
    "This organization exceeds the MVP query limit. Contact the operator.",
  );
  return result.docs.map(serialize);
}
export async function get(collection, value) {
  const doc = await collection.doc(id(value)).get();
  assert(doc.exists, 404, "NOT_FOUND", "Resource not found.");
  return serialize(doc);
}
export function paginate(rows, params) {
  const page = Number(params.get("page") || 1),
    limit = Number(params.get("limit") || 20);
  assert(
    Number.isInteger(page) &&
      page > 0 &&
      Number.isInteger(limit) &&
      limit > 0 &&
      limit <= 100,
    400,
    "VALIDATION_ERROR",
    "Invalid page or limit (maximum 100).",
  );
  return {
    items: rows.slice((page - 1) * limit, page * limit),
    totalCount: rows.length,
    totalPages: Math.ceil(rows.length / limit),
    currentPage: page,
  };
}
export const now = () => new Date().toISOString();
export function errorResponse(error) {
  const known = error instanceof AppError;
  const conflict =
    [6, 10, "ABORTED", "aborted"].includes(error.code) ||
    (error.code === 3 &&
      /Transaction is invalid or closed/.test(
        error.details || error.message || "",
      )) ||
    error.code === "auth/email-already-exists" ||
    error.code === "auth/uid-already-exists";
  if (!known && !conflict)
    console.error("Teamly API failure", {
      code: error.code || "INTERNAL_ERROR",
    });
  return Response.json(
    {
      success: false,
      error: {
        code: known ? error.code : conflict ? "CONFLICT" : "INTERNAL_ERROR",
        message: known
          ? error.message
          : conflict
            ? "Resource or transaction conflict. Refresh and retry."
            : "Service unavailable. Check server configuration or try again.",
      },
    },
    {
      status: known ? error.status : conflict ? 409 : 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
