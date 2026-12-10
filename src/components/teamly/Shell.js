"use client";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { PrivateImage } from "./shared";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/authContext";
import { Button } from "@/components/ui/button";
const employeeLinks = [
  ["dashboard", "Dashboard"],
  ["leave", "My leave"],
  ["calendar", "Team calendar"],
  ["notifications", "Notifications"],
  ["profile", "My profile"],
];
const adminLinks = [
  ["employees", "Employees"],
  ["departments", "Departments"],
  ["requests", "Leave requests"],
  ["balances", "Leave balances"],
  ["settings", "Settings"],
];
export default function Shell({ children }) {
  const { currentUser, loading, error, logout } = useAuth();
  const settings = useQuery({
    queryKey: ["settings", {}],
    queryFn: ({ signal }) => api("settings", { signal }),
    enabled: Boolean(currentUser),
  });
  const router = useRouter(),
    pathname = usePathname();
  useEffect(() => {
    if (!loading && !currentUser) router.replace("/auth/login");
  }, [loading, currentUser, router]);
  if (loading || !currentUser)
    return (
      <main className="p-8" role="status">
        {error || "Loading your workspace..."}
      </main>
    );
  const links = [
    ...employeeLinks.slice(0, 1),
    ...(currentUser.role === "admin" ? adminLinks : []),
    ...employeeLinks.slice(1),
  ];
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background px-4 py-4 md:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 text-xl font-bold tracking-tight text-teal-800"
          >
            <PrivateImage
              key={settings.data?.logoFileId}
              fileId={settings.data?.logoFileId}
              alt="Organization logo"
            />
            Teamly{" "}
            <span className="hidden text-sm font-normal text-muted-foreground sm:inline">
              Plan together. Work better.
            </span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span>
              {currentUser.name} | {currentUser.role}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await logout();
                router.replace("/auth/login");
              }}
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl md:grid-cols-[210px_1fr]">
        <nav
          aria-label="Main navigation"
          className="flex gap-1 overflow-x-auto border-b p-3 md:flex-col md:border-b-0 md:border-r md:p-5"
        >
          {links.map(([href, label]) => (
            <Link
              key={href}
              href={`/${href}`}
              aria-current={pathname === `/${href}` ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-sm ${pathname === `/${href}` ? "bg-teal-800 font-medium text-white" : "hover:bg-muted"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <main className="min-w-0 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
