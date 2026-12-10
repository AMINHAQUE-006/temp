"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/authContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
export default function AuthForm({ reset = false }) {
  const { login, logout, loading, error, currentUser, getPasswordResetEmail } =
    useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false),
    [feedback, setFeedback] = useState("");
  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setFeedback("");
    const data = new FormData(event.currentTarget);
    try {
      if (reset) {
        await getPasswordResetEmail(data.get("email"));
        setFeedback(
          "If this account can receive a reset email, a link will arrive shortly.",
        );
      } else {
        await login(data.get("email"), data.get("password"));
        router.replace("/dashboard");
      }
    } catch {
      setFeedback(
        reset
          ? "If this account can receive a reset email, a link will arrive shortly."
          : "Unable to sign in. Check your email and password or contact your administrator.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="mx-auto flex min-h-[80vh] max-w-5xl items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            {reset ? "Reset your password" : "Welcome to Teamly"}
          </CardTitle>
          <CardDescription>
            {reset
              ? "We will send a secure password reset link."
              : "Sign in to plan your time away and coordinate with your team."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {currentUser && (
            <p>
              You are signed in.{" "}
              <Link className="underline" href="/dashboard">
                Open dashboard
              </Link>
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {feedback && (
            <p role="status" className="text-sm">
              {feedback}
            </p>
          )}
          <form onSubmit={submit} className="space-y-4">
            <label className="grid gap-2 text-sm font-medium">
              Email
              <Input
                required
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
              />
            </label>
            {!reset && (
              <label className="grid gap-2 text-sm font-medium">
                Password
                <Input
                  required
                  type="password"
                  name="password"
                  autoComplete="current-password"
                />
              </label>
            )}
            <Button
              type="submit"
              className="w-full"
              disabled={pending || loading}
            >
              {pending || loading
                ? "Please wait..."
                : reset
                  ? "Send reset link"
                  : "Sign in"}
            </Button>
          </form>
          <Link
            href={reset ? "/auth/login" : "/auth/get-password-reset-email"}
            className="block text-sm underline"
          >
            {reset ? "Back to sign in" : "Forgot your password?"}
          </Link>
          {error && (
            <Button variant="outline" onClick={logout}>
              Clear sign-in session
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
