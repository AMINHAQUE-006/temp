"use client";
import Link from "next/link";
import { useLeaveStatsQuery } from "@/hooks/rest/leave";
import { Empty, Heading, Panel, State } from "./shared";
export default function Dashboard() {
  const query = useLeaveStatsQuery(),
    data = query.data;
  return (
    <>
      <Heading
        title="Dashboard"
        description={
          data
            ? `Your team at a glance | ${data.today}`
            : "Your team at a glance"
        }
      />
      <State query={query}>
        {data && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
              {[
                ["Active employees", data.totalEmployees],
                ["Departments", data.totalDepartments],
                ["On leave today", data.onLeave],
                ["Available today", data.available],
                ["Pending requests", data.pending],
              ].map(([label, value]) => (
                <Panel key={label}>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-2 text-3xl font-semibold">{value}</p>
                </Panel>
              ))}
            </div>
            <Panel title="Staffing warnings">
              {data.conflicts.length ? (
                data.conflicts.map((row) => (
                  <p
                    key={row.departmentId}
                    className="mb-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900"
                  >
                    {row.departmentName}: {row.available} available; minimum{" "}
                    {row.minimumStaffing}.
                  </p>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  All departments meet their minimum staffing today.
                </p>
              )}
              <Link className="mt-4 block text-sm underline" href="/calendar">
                Explore the team calendar
              </Link>
            </Panel>
            <Panel title="Department availability">
              <div className="grid gap-3 sm:grid-cols-2">
                {data.availability.map((row) => (
                  <div key={row.departmentId} className="rounded-lg border p-4">
                    <h3>{row.departmentName}</h3>
                    <p className="mt-2 text-sm">
                      {row.available} available | {row.unavailable} on leave |{" "}
                      {row.total} active
                    </p>
                  </div>
                ))}
              </div>
              {!data.availability.length && (
                <Empty>Create a department to see availability.</Empty>
              )}
            </Panel>
            <Panel title="Upcoming approved leave">
              {data.upcoming.length ? (
                <ul className="divide-y">
                  {data.upcoming.map((r) => (
                    <li key={r.id} className="py-3 text-sm">
                      <span className="font-medium">{r.employeeName}</span> ?{" "}
                      {r.leaveStartDate} to {r.leaveEndDate} | {r.days} days
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No upcoming approved leave.</Empty>
              )}
            </Panel>
          </div>
        )}
      </State>
    </>
  );
}
