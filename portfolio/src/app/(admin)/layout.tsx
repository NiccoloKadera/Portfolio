import type { Metadata } from "next";
import { Suspense } from "react";
import "./admin.css";

export const metadata: Metadata = {
  title: "Admin – Portfolio",
  robots: { index: false, follow: false },
};

// Separate root layout: the admin styles never reach the public site
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: required by next-themes, used by Next Admin
    <html lang="it" suppressHydrationWarning>
      <body>
        <Suspense>{children}</Suspense>
      </body>
    </html>
  );
}
