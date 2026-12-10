"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Empty,
  Field,
  Heading,
  Panel,
  selectClass,
  State,
  useResource,
} from "./shared";
const localToday = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
export default function Calendar() {
  const [from, setFrom] = useState(localToday),
    [to, setTo] = useState(localToday),
    [departmentId, setDepartment] = useState("");
  const query = useResource("availability", { from, to, departmentId }),
    departments = useResource("departments");
  return (
    <>
      <Heading
        title="Team calendar"
        description="Approved leave and department availability. View up to 93 days at a time."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Field label="From date">
          <Input
            type="date"
            required
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To date">
          <Input
            type="date"
            required
            min={from}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Field label="Department">
          <select
            value={departmentId}
            className={selectClass}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="">All departments</option>
            {departments.data
              ?.filter((d) => d.active)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </Field>
      </div>
      <State query={query}>
        <div className="grid gap-4 lg:grid-cols-2">
          {query.data?.map((row) => (
            <Panel
              key={`${row.date}-${row.departmentId}`}
              title={`${row.date} | ${row.departmentName}`}
            >
              <p className="text-sm">
                {row.available} available of {row.total} | minimum{" "}
                {row.minimumStaffing}
              </p>
              {row.conflict && (
                <p className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-900">
                  Staffing conflict: below minimum availability.
                </p>
              )}
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <h3 className="text-sm">Available</h3>
                  <p className="mt-2 text-muted-foreground">
                    {row.availableEmployees.map((e) => e.name).join(", ") ||
                      "None"}
                  </p>
                </div>
                <div>
                  <h3 className="text-sm">On leave</h3>
                  <p className="mt-2 text-muted-foreground">
                    {row.unavailableEmployees.map((e) => e.name).join(", ") ||
                      "None"}
                  </p>
                </div>
              </div>
            </Panel>
          ))}
        </div>
        {!query.data?.length && (
          <Empty>No active departments in this selection.</Empty>
        )}
      </State>
    </>
  );
}
