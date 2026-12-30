"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { withBasePath } from "@/lib/base-path";
import { motion, MotionConfig } from "framer-motion";
import {
  ArrowLeft,
  Award,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  Users,
} from "lucide-react";
import { usePermissions } from "@/components/auth/permissions";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

/**
 * `permission` is the one the page behind the entry checks with
 * `requirePageAccess`, so an entry is shown exactly when following it
 * would not bounce straight back here. The dashboard has none: it is where
 * that redirect lands, and every role that gets a session can read it.
 */
type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
};

const NAV_GROUPS: NavItem[][] = [
  [
    { label: "Dashboard", href: "/", icon: LayoutDashboard },
    { label: "Applicants", href: "/applicants", icon: Users, permission: "applicants.view" },
    { label: "Scholars", href: "/scholars", icon: GraduationCap, permission: "scholars.view" },
    {
      label: "Past beneficiaries",
      href: "/past-beneficiaries",
      icon: Award,
      permission: "beneficiaries.view",
    },
  ],
  [{ label: "Resources", href: "/resources", icon: FileText, permission: "resources.view" }],
];

// These leave the app, so they are plain <a href> with paths at the website's
// root. A next/link would get BASE_PATH prefixed onto them and point at
// /admin/scholarships/admin/registrations.
const FOOTER_LINKS = [
  { label: "Return to website", href: "https://wahomefoundation.com/", icon: ArrowLeft },
  { label: "Admin dashboard", href: "/admin/registrations", icon: LayoutGrid },
];

const ITEM_CLASS =
  "relative flex h-11 w-full items-center justify-center gap-3 rounded-md text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:justify-start lg:px-3";

export function Sidebar() {
  const pathname = usePathname();
  const permissions = usePermissions();

  // Empty groups are dropped as well, so a role that reaches none of a group's
  // pages does not leave a divider behind with nothing under it.
  const groups = NAV_GROUPS.map((items) =>
    items.filter((item) => !item.permission || permissions.has(item.permission))
  ).filter((items) => items.length > 0);

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(href + "/");
  }

  return (
    <MotionConfig reducedMotion="user">
      <aside className="sticky top-0 flex h-screen w-16 shrink-0 flex-col bg-[var(--sidebar-bg)] px-2 pb-3 lg:w-60 lg:px-3">
        <Link
          href="/"
          aria-label="Wahome Foundation Student Center, dashboard"
          className="mb-5 mt-5 flex shrink-0 flex-col items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:items-start lg:px-3"
        >
          <Image
            src={withBasePath("/wahome-logo.png")}
            alt=""
            width={40}
            height={40}
            priority
            className="h-9 w-9 object-cover object-left lg:hidden"
          />
          <Image
            src={withBasePath("/wahome-logo.png")}
            alt=""
            width={150}
            height={43}
            priority
            className="hidden h-auto w-[150px] lg:block"
          />
          <span className="mt-2 hidden font-heading text-base text-foreground lg:block">Student Center</span>
        </Link>

        <nav aria-label="Main" className="flex flex-1 flex-col gap-6 overflow-y-auto p-0.5">
          {groups.map((items) => (
            <ul key={items[0].href} className="space-y-1">
              {items.map((item) => {
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={item.label}
                      aria-label={item.label}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        ITEM_CLASS,
                        active
                          ? "font-semibold text-primary-foreground"
                          : "text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-foreground"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-active"
                          className="absolute inset-0 rounded-md bg-primary"
                          transition={{ type: "spring", stiffness: 520, damping: 42 }}
                        />
                      )}
                      <item.icon className="relative h-[18px] w-[18px] shrink-0" />
                      <span className="relative hidden lg:inline">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
        </nav>

        <ul className="mt-6 shrink-0 space-y-1 border-t border-[var(--sidebar-hover)] p-0.5 pt-3">
          {FOOTER_LINKS.map((item) => (
            <li key={item.href}>
              <a
                href={item.href}
                title={item.label}
                aria-label={item.label}
                className={cn(
                  ITEM_CLASS,
                  "text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-foreground"
                )}
              >
                <item.icon className="h-[18px] w-[18px] shrink-0" />
                <span className="hidden lg:inline">{item.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </aside>
    </MotionConfig>
  );
}
