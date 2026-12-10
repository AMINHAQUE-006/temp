import Link from "next/link";
export default function AuthLayout({ children }) {
  return (
    <>
      <header className="border-b px-6 py-4">
        <Link href="/" className="text-xl font-bold tracking-tight">
          Teamly
          <span className="ml-3 text-sm font-normal text-muted-foreground">
            Plan together. Work better.
          </span>
        </Link>
      </header>
      {children}
    </>
  );
}
