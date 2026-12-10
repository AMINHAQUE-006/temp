import test from "node:test";
import assert from "node:assert/strict";
import {
  assertMembership,
  availabilityForDate,
  calculateDays,
  dateOnly,
  datesBetween,
  overlap,
  reserveBalance,
  todayIn,
  transition,
} from "../src/lib/domain.mjs";
import { validateProject } from "../src/firebase/admin-config.mjs";
const employee = { uid: "u1", role: "employee" },
  admin = { uid: "admin", role: "admin" };
const request = {
  employeeId: "u1",
  status: "PENDING",
  leaveStartDate: "2027-01-10",
  leaveEndDate: "2027-01-12",
};
test("calendar days remain inclusive and do not depend on server DST", () => {
  assert.equal(calculateDays("2027-03-13", "2027-03-15").length, 3);
  assert.equal(calculateDays("2028-02-28", "2028-03-01").length, 3);
});
test("working-day configuration is explicit", () => {
  assert.deepEqual(calculateDays("2027-01-01", "2027-01-04", [1, 2, 3, 4, 5]), [
    "2027-01-01",
    "2027-01-04",
  ]);
  assert.throws(() =>
    calculateDays("2027-01-02", "2027-01-03", [1, 2, 3, 4, 5]),
  );
});
test("invalid, reversed, cross-year and oversized date ranges fail", () => {
  for (const date of ["2027-02-29", "2027-13-01", "oops", "2027-1-1"])
    assert.throws(() => dateOnly(date));
  assert.throws(() => calculateDays("2027-01-02", "2027-01-01"));
  assert.throws(() => calculateDays("2027-12-31", "2028-01-01"));
  assert.throws(() => datesBetween("2027-01-01", "2027-06-01", 93));
});
test("organization time zone determines today's date", () =>
  assert.equal(
    todayIn("Asia/Kolkata", new Date("2027-01-01T20:00:00Z")),
    "2027-01-02",
  ));
test("paid reservations cannot become negative", () => {
  assert.equal(reserveBalance(5, 3), 2);
  assert.throws(() => reserveBalance(2, 3));
  assert.throws(() => reserveBalance(NaN, 1));
});
test("employees cannot approve or act on another employee's request", () => {
  assert.throws(() => transition(request, "approve", employee, "2027-01-01"));
  assert.throws(() =>
    transition(
      request,
      "cancel",
      { uid: "u2", role: "employee" },
      "2027-01-01",
    ),
  );
});
test("admin can review pending requests and duplicate decisions fail", () => {
  assert.equal(transition(request, "approve", admin, "2027-01-01"), "APPROVED");
  assert.equal(transition(request, "reject", admin, "2027-01-01"), "REJECTED");
  for (const status of ["APPROVED", "REJECTED", "CANCELLED"])
    assert.throws(() =>
      transition({ ...request, status }, "approve", admin, "2027-01-01"),
    );
});
test("administrators cannot approve their own requests", () =>
  assert.throws(() =>
    transition(
      { ...request, employeeId: "admin" },
      "approve",
      admin,
      "2027-01-01",
    ),
  ));
test("cancellation preserves a terminal status and guards started approved leave", () => {
  assert.equal(
    transition(request, "cancel", employee, "2027-01-01"),
    "CANCELLED",
  );
  assert.equal(
    transition(
      { ...request, status: "APPROVED" },
      "cancel",
      employee,
      "2027-01-01",
    ),
    "CANCELLED",
  );
  assert.throws(() =>
    transition(
      { ...request, status: "APPROVED" },
      "cancel",
      employee,
      "2027-01-10",
    ),
  );
  assert.throws(() =>
    transition(
      { ...request, status: "CANCELLED" },
      "cancel",
      employee,
      "2027-01-01",
    ),
  );
});
test("live membership prevents inactive or cross-organization access", () => {
  assertMembership(
    { organizationId: "a" },
    { active: true, role: "admin" },
    "a",
  );
  for (const [membership, staff, org] of [
    [null, { active: true, role: "employee" }, "a"],
    [{ organizationId: "b" }, { active: true, role: "admin" }, "a"],
    [{ organizationId: "a" }, { active: false, role: "admin" }, "a"],
    [{ organizationId: "a" }, { active: true, role: "owner" }, "a"],
  ])
    assert.throws(() => assertMembership(membership, staff, org));
});
test("inclusive overlapping leave is detected", () => {
  assert.equal(
    overlap(request, {
      leaveStartDate: "2027-01-12",
      leaveEndDate: "2027-01-13",
    }),
    true,
  );
  assert.equal(
    overlap(request, {
      leaveStartDate: "2027-01-13",
      leaveEndDate: "2027-01-14",
    }),
    false,
  );
});
const employees = [
  { id: "u1", name: "One", active: true, departmentId: "d" },
  { id: "u2", name: "Two", active: true, departmentId: "d" },
  { id: "inactive", name: "Inactive", active: false, departmentId: "d" },
  { id: "other", name: "Other", active: true, departmentId: "x" },
];
const departments = [
  { id: "d", name: "Engineering", active: true, minimumStaffing: 1 },
  { id: "x", name: "Sales", active: true, minimumStaffing: 0 },
  { id: "archived", name: "Archived", active: false, minimumStaffing: 1 },
];
test("availability deduplicates approved absence and excludes inactive employees", () => {
  const leave = { ...request, status: "APPROVED" };
  const rows = availabilityForDate(
    employees,
    departments,
    [leave, leave, { ...request, employeeId: "u2", status: "PENDING" }],
    "2027-01-10",
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].total, 2);
  assert.equal(rows[0].unavailable, 1);
  assert.equal(rows[0].available, 1);
  assert.equal(rows[0].conflict, false);
  assert.equal(rows[1].available, 1);
});
test("proposed request previews staffing conflict without exposing private reasons", () => {
  const row = availabilityForDate(
    employees,
    departments,
    [{ ...request, status: "APPROVED", reason: "private" }],
    "2027-01-10",
    { ...request, employeeId: "u2" },
  )[0];
  assert.equal(row.available, 0);
  assert.equal(row.conflict, true);
  assert.equal(JSON.stringify(row).includes("private"), false);
});
test("non-working dates are excluded when charged dates were snapshotted", () => {
  const row = availabilityForDate(
    employees,
    departments,
    [{ ...request, status: "APPROVED", chargedDates: ["2027-01-11"] }],
    "2027-01-10",
  )[0];
  assert.equal(row.unavailable, 0);
});
test("project safeguards reject mismatch, incomplete emulator setup and foreign credentials", () => {
  const env = {
    FIREBASE_PROJECT_ID: "teamly-test",
    TEAMLY_ALLOWED_FIREBASE_PROJECT_ID: "teamly-test",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "teamly-test",
  };
  assert.equal(validateProject(env).projectId, "teamly-test");
  assert.throws(() =>
    validateProject({
      ...env,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "other-project",
    }),
  );
  assert.throws(() =>
    validateProject({ ...env, FIRESTORE_EMULATOR_HOST: "localhost:8080" }),
  );
  assert.throws(() =>
    validateProject({
      ...env,
      FIREBASE_CLIENT_EMAIL: "account@foreign.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: "placeholder",
    }),
  );
});
test("both local Firebase emulators require a demo project", () => {
  const env = {
    FIREBASE_PROJECT_ID: "demo-teamly",
    TEAMLY_ALLOWED_FIREBASE_PROJECT_ID: "demo-teamly",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-teamly",
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
  };
  assert.equal(validateProject(env).emulator, true);
  assert.throws(() =>
    validateProject({
      ...env,
      FIRESTORE_EMULATOR_HOST: "remote.example.invalid:8080",
    }),
  );
});
