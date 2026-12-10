"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AdminOnly,
  Empty,
  Field,
  Heading,
  Panel,
  State,
  useAction,
  useResource,
} from "./shared";
export default function Departments() {
  const query = useResource("departments"),
    action = useAction();
  const [selected, setSelected] = useState(null);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await action.mutateAsync({
        path: selected ? `departments/${selected.id}` : "departments",
        method: selected ? "PATCH" : "POST",
        body: {
          name: form.get("name"),
          minimumStaffing: Number(form.get("minimumStaffing")),
          active: true,
        },
      });
      setSelected(null);
      event.target.reset();
    } catch {}
  }
  return (
    <AdminOnly>
      <Heading
        title="Departments"
        description="Set the minimum available workforce for each department."
      />
      <div className="space-y-5">
        <Panel title={selected ? "Edit department" : "Create department"}>
          <form
            key={selected?.id || "new"}
            onSubmit={submit}
            className="flex flex-wrap items-end gap-3"
          >
            <Field label="Department name">
              <Input
                name="name"
                required
                maxLength={100}
                defaultValue={selected?.name}
              />
            </Field>
            <Field label="Minimum available employees">
              <Input
                name="minimumStaffing"
                type="number"
                required
                min={0}
                max={10000}
                defaultValue={selected?.minimumStaffing || 0}
              />
            </Field>
            <Button disabled={action.isPending}>Save department</Button>
            {selected && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelected(null)}
              >
                Cancel edit
              </Button>
            )}
          </form>
        </Panel>
        <State query={query}>
          <div className="grid gap-4 sm:grid-cols-2">
            {query.data?.map((d) => (
              <Panel key={d.id} title={d.name}>
                <p className="text-sm">
                  Minimum staffing: {d.minimumStaffing} |{" "}
                  {d.active ? "Active" : "Archived"}
                </p>
                <div className="mt-4 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelected(d)}
                  >
                    {d.active ? "Edit" : "Restore"}
                  </Button>
                  {d.active && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={action.isPending}
                      onClick={() =>
                        action.mutate({
                          path: `departments/${d.id}`,
                          method: "DELETE",
                        })
                      }
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </Panel>
            ))}
          </div>
          {!query.data?.length && <Empty>No departments yet.</Empty>}
        </State>
      </div>
    </AdminOnly>
  );
}
