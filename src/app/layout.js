import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/authContext";
import { ReactQueryClientProvider } from "@/contexts/ReactQueryClientProvider";
import "@/styles/globals.css";
export const metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  ),
  title: { default: "Teamly", template: "%s | Teamly" },
  description:
    "Plan together. Work better. Employee leave and department availability.",
};
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <ReactQueryClientProvider>
          <AuthProvider>{children}</AuthProvider>
        </ReactQueryClientProvider>
        <Toaster />
        <Sonner richColors closeButton />
      </body>
    </html>
  );
}
