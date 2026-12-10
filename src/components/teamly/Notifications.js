"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  Heading,
  Pager,
  Panel,
  State,
  useAction,
  useResource,
} from "./shared";
export default function Notifications() {
  const [page, setPage] = useState(1);
  const query = useResource("notifications", { page }),
    action = useAction();
  return (
    <>
      <Heading
        title="Notifications"
        description="In-app updates work without push notifications."
      />
      <State query={query}>
        <div className="space-y-3">
          {query.data?.items.map((n) => (
            <Panel key={n.id}>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p
                    className={
                      n.isRead
                        ? "text-sm text-muted-foreground"
                        : "text-sm font-semibold"
                    }
                  >
                    {n.message}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                {!n.isRead && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({
                        path: `notifications/${n.id}`,
                        method: "PATCH",
                        body: { read: true },
                      })
                    }
                  >
                    Mark as read
                  </Button>
                )}
              </div>
            </Panel>
          ))}
        </div>
        {!query.data?.items.length && <Empty>You are all caught up.</Empty>}
        <Pager data={query.data} page={page} setPage={setPage} />
      </State>
    </>
  );
}
