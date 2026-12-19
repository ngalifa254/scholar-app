"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { UserMenu, type SignedInUser } from "./UserMenu";

export function AppShell({
  user,
  children,
}: {
  /** Null on the login page, and whenever there is no valid session. */
  user: SignedInUser | null;
  children: React.ReactNode;
}) {
  const isLoginPage = usePathname() === "/login";

  if (isLoginPage) return <>{children}</>;

  return (
    <>
      <Sidebar />
      <div className="min-w-0 flex-1 flex flex-col min-h-screen overflow-auto">
        {user && (
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-end border-b border-border bg-background/90 px-6 backdrop-blur lg:px-8">
            <UserMenu user={user} />
          </header>
        )}
        {children}
      </div>
    </>
  );
}
