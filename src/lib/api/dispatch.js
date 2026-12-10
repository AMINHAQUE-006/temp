import { multipart } from "./multipart";
import "server-only";
import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { assert } from "@/lib/domain.mjs";
import { body, get, id, list, now, paginate, requireAdmin } from "./server";
import * as schema from "@/lib/validation/schemas";
import {
  createEmployee,
  publicEmployees,
  saveDepartment,
  updateEmployee,
} from "@/services/employee.service";
import {
  actOnLeave,
  adjustBalance,
  editLeave,
  initializeBalance,
  submitLeave,
} from "@/services/leave.service";
import { dashboard, getAvailability } from "@/services/availability.service";
import {
  deleteFile,
  readFile,
  replaceFile,
  uploadFile,
} from "@/services/storage.service";

export async function dispatch(request, actor, path) {
  const method = request.method,
    route = path.join("/"),
    params = new URL(request.url).searchParams;
  if (
    path[0] === "employees" ||
    (["departments", "settings"].includes(path[0]) && method !== "GET") ||
    (path[0] === "leave" &&
      ["types", "balances"].includes(path[1]) &&
      method !== "GET")
  )
    requireAdmin(actor);
  const is = (verb, value) => method === verb && route === value;
  if (is("GET", "me"))
    return {
      ...(await get(actor.org.collection("employees"), actor.uid)),
      organizationId: actor.organizationId,
    };
  if (is("PATCH", "me")) {
    const patch = await body(request, schema.profileSchema);
    await actor.org
      .collection("employees")
      .doc(actor.uid)
      .update({ ...patch, updatedAt: now() });
    return get(actor.org.collection("employees"), actor.uid);
  }
  if (is("GET", "settings")) {
    const org = (await actor.org.get()).data();
    return {
      name: org.name,
      timeZone: org.timeZone,
      workingDays: org.workingDays,
      logoFileId: org.logoFileId || null,
    };
  }
  if (is("PATCH", "settings")) {
    requireAdmin(actor);
    const values = await body(request, schema.settingsSchema);
    await actor.org.update({ ...values, updatedAt: now() });
    return values;
  }
  if (is("GET", "employees")) {
    requireAdmin(actor);
    let rows = await publicEmployees(actor);
    if (params.has("search")) {
      const search = params.get("search").toLowerCase();
      rows = rows.filter((e) =>
        `${e.name} ${e.email} ${e.id}`.toLowerCase().includes(search),
      );
    }
    if (params.has("departmentId"))
      rows = rows.filter((e) => e.departmentId === params.get("departmentId"));
    if (params.has("active"))
      rows = rows.filter((e) => e.active === (params.get("active") === "true"));
    return paginate(
      rows.sort((a, b) => a.name.localeCompare(b.name)),
      params,
    );
  }
  if (is("POST", "employees"))
    return createEmployee(actor, await body(request, schema.employeeSchema));
  if (path[0] === "employees" && path.length === 2) {
    requireAdmin(actor);
    if (method === "GET")
      return get(actor.org.collection("employees"), path[1]);
    if (method === "PATCH")
      return updateEmployee(
        actor,
        path[1],
        await body(request, schema.employeePatch),
      );
    if (method === "DELETE")
      return updateEmployee(actor, path[1], { active: false });
  }
  if (is("GET", "departments"))
    return list(actor.org.collection("departments"));
  if (is("POST", "departments"))
    return saveDepartment(
      actor,
      null,
      await body(request, schema.departmentSchema),
    );
  if (path[0] === "departments" && path.length === 2) {
    if (method === "GET")
      return get(actor.org.collection("departments"), path[1]);
    if (method === "PATCH")
      return saveDepartment(
        actor,
        path[1],
        await body(request, schema.departmentPatch),
      );
    if (method === "DELETE") return saveDepartment(actor, path[1], {}, true);
  }
  if (is("GET", "leave/types")) return list(actor.org.collection("leaveTypes"));
  if (is("POST", "leave/types")) {
    requireAdmin(actor);
    const values = await body(request, schema.leaveTypeSchema);
    await actor.org
      .collection("leaveTypes")
      .doc(values.code)
      .create({ ...values, createdAt: now() });
    return get(actor.org.collection("leaveTypes"), values.code);
  }
  if (
    path[0] === "leave" &&
    path[1] === "types" &&
    path.length === 3 &&
    ["PATCH", "DELETE"].includes(method)
  ) {
    requireAdmin(actor);
    const ref = actor.org.collection("leaveTypes").doc(id(path[2]));
    const values =
      method === "DELETE"
        ? { active: false }
        : await body(request, schema.leaveTypePatch);
    await get(actor.org.collection("leaveTypes"), path[2]);
    await ref.update({ ...values, updatedAt: now() });
    return get(actor.org.collection("leaveTypes"), path[2]);
  }
  if (is("GET", "leave/requests")) {
    let query = actor.org.collection("leaveRequests");
    if (actor.role !== "admin" || params.get("mine") === "true")
      query = query.where("employeeId", "==", actor.uid);
    let rows = await list(query);
    for (const field of ["status", "employeeId", "leaveTypeCode"])
      if (params.has(field))
        rows = rows.filter((r) => r[field] === params.get(field));
    if (params.has("from")) {
      const { dateOnly } = await import("@/lib/domain.mjs");
      dateOnly(params.get("from"));
      rows = rows.filter((r) => r.leaveEndDate >= params.get("from"));
    }
    if (params.has("to")) {
      const { dateOnly } = await import("@/lib/domain.mjs");
      dateOnly(params.get("to"));
      rows = rows.filter((r) => r.leaveStartDate <= params.get("to"));
    }
    return paginate(
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      params,
    );
  }
  if (is("POST", "leave/requests"))
    return submitLeave(actor, await body(request, schema.leaveSchema));
  if (path[0] === "leave" && path[1] === "requests" && path.length === 3) {
    if (method === "GET") {
      const row = await get(actor.org.collection("leaveRequests"), path[2]);
      assert(
        actor.role === "admin" || row.employeeId === actor.uid,
        403,
        "FORBIDDEN",
        "Request belongs to another employee.",
      );
      return row;
    }
    if (method === "PATCH")
      return editLeave(
        actor,
        path[2],
        await body(request, schema.reasonSchema),
      );
  }
  if (
    path[0] === "leave" &&
    path[1] === "requests" &&
    path.length === 4 &&
    method === "POST" &&
    ["approve", "reject", "cancel"].includes(path[3])
  ) {
    const values = await body(request, schema.actionSchema);
    assert(
      path[3] !== "reject" || values.remarks.length > 0,
      400,
      "VALIDATION_ERROR",
      "Provide rejection remarks.",
    );
    return actOnLeave(actor, path[2], path[3], values.remarks);
  }
  if (is("GET", "leave/balances")) {
    const year = Number(params.get("year") || new Date().getUTCFullYear());
    assert(
      Number.isInteger(year) && year >= 2000 && year <= 2200,
      400,
      "VALIDATION_ERROR",
      "Invalid year.",
    );
    const uid = actor.role === "admin" ? params.get("employeeId") : actor.uid;
    let query = actor.org.collection("leaveBalances");
    if (uid) query = query.where("employeeId", "==", id(uid));
    return (await list(query)).filter((b) => b.year === year);
  }
  if (is("POST", "leave/balances")) {
    const values = await body(
      request,
      z.object({ employeeId: z.string(), year: z.number().int() }).strict(),
    );
    return initializeBalance(actor, values.employeeId, values.year);
  }
  if (
    path[0] === "leave" &&
    path[1] === "balances" &&
    path.length === 3 &&
    method === "PATCH"
  )
    return adjustBalance(
      actor,
      path[2],
      await body(request, schema.balanceSchema),
    );
  if (is("GET", "availability")) return getAvailability(actor, params);
  if (is("GET", "availability/conflicts"))
    return (await getAvailability(actor, params)).filter((row) => row.conflict);
  if (is("GET", "dashboard")) return dashboard(actor);
  if (is("GET", "notifications")) {
    const rows = (await list(actor.org.collection("notifications"))).filter(
      (n) =>
        n.recipientId === actor.uid ||
        (actor.role === "admin" && n.audience.startsWith("admins")),
    );
    return paginate(
      rows
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((n) => ({
          ...n,
          isRead: n.readBy.includes(actor.uid),
          readBy: undefined,
        })),
      params,
    );
  }
  if (path[0] === "notifications" && path.length === 2 && method === "PATCH") {
    await body(request, z.object({ read: z.literal(true) }).strict());
    const row = await get(actor.org.collection("notifications"), path[1]);
    assert(
      row.recipientId === actor.uid ||
        (actor.role === "admin" && row.audience.startsWith("admins")),
      403,
      "FORBIDDEN",
      "Notification belongs to another user.",
    );
    await actor.org
      .collection("notifications")
      .doc(path[1])
      .update({ readBy: FieldValue.arrayUnion(actor.uid) });
    return { id: path[1], isRead: true };
  }
  if (is("GET", "files")) {
    let query = actor.org.collection("files");
    if (actor.role !== "admin") query = query.where("ownerId", "==", actor.uid);
    return (await list(query)).filter(
      (file) => !file.state || file.state === "ready",
    );
  }
  if (is("POST", "files")) return uploadFile(actor, await multipart(request));
  if (path[0] === "files" && path.length === 2) {
    if (method === "GET")
      return readFile(actor, path[1], params.get("metadata") === "true");
    if (method === "PATCH")
      return replaceFile(actor, path[1], await multipart(request));
    if (method === "DELETE") return deleteFile(actor, path[1]);
  }
  assert(false, 404, "NOT_FOUND", "Endpoint or method not found.");
}
