import { readFile } from "node:fs/promises";
import { context, run } from "./environment.mjs";
import { todayIn } from "../src/lib/domain.mjs";
await run(async () => {
  const { db, org } = context(),
    organization = await org.get();
  if (
    organization.data()?.product !== "Teamly" ||
    !organization.data().primaryAdminUid
  )
    throw new Error("Run setup:admin first.");
  const fixture = JSON.parse(
    await readFile(new URL("../seed-data/demo.json", import.meta.url), "utf8"),
  );
  const today = todayIn(organization.data().timeZone),
    year = Number(today.slice(0, 4));
  const future = new Date(`${today}T00:00:00Z`);
  future.setUTCDate(future.getUTCDate() + 7);
  const upcoming =
    future.getUTCFullYear() === year
      ? future.toISOString().slice(0, 10)
      : today;
  const approvedDate =
    upcoming === today
      ? new Date(Date.parse(today + "T00:00:00Z") - 86400000)
          .toISOString()
          .slice(0, 10)
      : today;
  const stamp = new Date().toISOString();
  const records = fixture.departments.map((d) => [
    "departments",
    d.id,
    { ...d, active: true, revision: 0 },
  ]);
  for (const e of fixture.employees) {
    records.push([
      "employees",
      e.id,
      {
        ...e,
        uid: e.id,
        email: `${e.id}@example.invalid`,
        designation: "Demo employee",
        role: "employee",
        active: true,
        demo: true,
        revision: 0,
      },
    ]);
    const reserved = e.id === "demo-riley" ? 2 : e.id === "demo-morgan" ? 1 : 0;
    records.push([
      "leaveBalances",
      `${e.id}_${year}`,
      {
        employeeId: e.id,
        year,
        leaves: [
          { leaveTypeCode: "PL", allocated: 18, balance: 18 - reserved },
          { leaveTypeCode: "SL", allocated: 12, balance: 12 },
        ],
      },
    ]);
  }
  for (const [suffix, employeeId, status, date] of [
    ["approved", "demo-riley", "APPROVED", approvedDate],
    ["upcoming", "demo-riley", "APPROVED", upcoming],
    ["pending", "demo-morgan", "PENDING", upcoming],
    ["rejected", "demo-jules", "REJECTED", today],
  ]) {
    const e = fixture.employees.find((e) => e.id === employeeId);
    records.push([
      "leaveRequests",
      `demo-${suffix}-${year}`,
      {
        employeeId,
        employeeName: e.name,
        departmentId: e.departmentId,
        leaveTypeCode: "PL",
        leaveStartDate: date,
        leaveEndDate: date,
        chargedDates: [date],
        days: 1,
        year,
        type: "PAID",
        paid: true,
        reserved: status !== "REJECTED",
        status,
        reason: "Fictional demonstration leave request.",
        remarks: "Demo fixture",
      },
    ]);
  }
  await db.runTransaction(async (tx) => {
    const targets = records.map(([collection, key, data]) => ({
      ref: org.collection(collection).doc(key),
      data,
    }));
    const snapshots = await Promise.all(targets.map((t) => tx.get(t.ref)));
    snapshots.forEach((s) => {
      if (s.exists && s.data().seed !== "teamly-demo-v1")
        throw new Error(
          "Fixture ID collides with non-demo data. No changes made.",
        );
    });
    targets.forEach((target, i) => {
      if (!snapshots[i].exists)
        tx.create(target.ref, {
          ...target.data,
          seed: "teamly-demo-v1",
          createdAt: stamp,
          updatedAt: stamp,
        });
    });
  });
  console.log(
    "Fictional Teamly fixtures initialized. Existing records preserved. No Authentication accounts were created.",
  );
});
