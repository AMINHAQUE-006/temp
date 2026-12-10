import "server-only";
import {
  assert,
  availabilityForDate,
  datesBetween,
  todayIn,
} from "@/lib/domain.mjs";
import { get, list, requireAdmin } from "@/lib/api/server";

export async function getAvailability(actor, params) {
  const settings = (await actor.org.get()).data();
  const start = params.get("from") || todayIn(settings.timeZone),
    end = params.get("to") || start;
  const dates = datesBetween(start, end, params.has("requestId") ? 366 : 93);
  const [employees, departments, requests] = await Promise.all([
    list(actor.org.collection("employees")),
    list(actor.org.collection("departments")),
    list(
      actor.org.collection("leaveRequests").where("status", "==", "APPROVED"),
    ),
  ]);
  let proposed;
  if (params.get("requestId")) {
    requireAdmin(actor);
    proposed = await get(
      actor.org.collection("leaveRequests"),
      params.get("requestId"),
    );
    assert(
      proposed.status === "PENDING",
      409,
      "INVALID_TRANSITION",
      "Preview a pending request.",
    );
  }
  const effectiveDepartment = proposed
    ? employees.find((e) => e.id === proposed.employeeId)?.departmentId
    : params.get("departmentId");
  return dates
    .flatMap((date) =>
      availabilityForDate(employees, departments, requests, date, proposed),
    )
    .filter(
      (row) => !effectiveDepartment || row.departmentId === effectiveDepartment,
    );
}
export async function dashboard(actor) {
  const settings = (await actor.org.get()).data();
  const today = todayIn(settings.timeZone);
  const [employees, departments, requests, availability] = await Promise.all([
    list(actor.org.collection("employees")),
    list(actor.org.collection("departments")),
    list(actor.org.collection("leaveRequests")),
    getAvailability(actor, new URLSearchParams({ from: today })),
  ]);
  const active = employees.filter((e) => e.active),
    activeIds = new Set(active.map((e) => e.id));
  const onLeave = new Set(
    requests
      .filter(
        (r) =>
          r.status === "APPROVED" &&
          activeIds.has(r.employeeId) &&
          r.chargedDates.includes(today),
      )
      .map((r) => r.employeeId),
  ).size;
  const mine =
    actor.role === "admin"
      ? requests
      : requests.filter((r) => r.employeeId === actor.uid);
  return {
    today,
    totalEmployees: active.length,
    totalDepartments: departments.filter((d) => d.active).length,
    onLeave,
    available: active.length - onLeave,
    pending: mine.filter((r) => r.status === "PENDING").length,
    upcoming: mine
      .filter(
        (r) =>
          r.status === "APPROVED" &&
          r.leaveEndDate >= today &&
          activeIds.has(r.employeeId),
      )
      .sort((a, b) => a.leaveStartDate.localeCompare(b.leaveStartDate))
      .slice(0, 10),
    availability,
    conflicts: availability.filter((a) => a.conflict),
  };
}
