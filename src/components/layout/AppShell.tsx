"use client";

import { usePathname } from "next/navigation";
import { PermissionProvider } from "@/components/auth/permissions";
import type { Permission } from "@/lib/permissions";
import { Sidebar } from "./Sidebar";
import { UserMenu, type SignedInUser } from "./UserMenu";

export function AppShell({
  user,
  permissions,
  children,
}: {
  /** Null on the login page, and whenever there is no valid session. */
  user: SignedInUser | null;
  /** The signed-in person's resolved permissions; empty when there is none. */
  permissions: readonly Permission[];
  children: React.ReactNode;
}) {
  const isLoginPage = usePathname() === "/login";

  if (isLoginPage) return <>{children}</>;

  return (
    <PermissionProvider permissions={permissions}>
      <Sidebar />
      <div className="min-w-0 flex-1 flex flex-col min-h-screen overflow-auto">
        {user && (
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-end border-b border-border bg-background/90 px-6 backdrop-blur lg:px-8">
            <UserMenu user={user} />
          </header>
        )}
        {children}
      </div>
    </PermissionProvider>
  );
}
