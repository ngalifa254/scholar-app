"use client";

import { createContext, useContext, useMemo } from "react";
import type { Permission } from "@/lib/permissions";

/**
 * The signed-in person's resolved permissions, for the components that draw
 * buttons out of them.
 *
 * It is a convenience, not a control. The set is handed to the browser, where
 * anyone can edit it, so every permission in it is checked again inside the
 * server action or the page that acts on it -- a server action is a public
 * endpoint. What this gives us is a UI that does not offer what the server
 * would refuse, and one place that decides it: before this, a page worked out
 * whether the signed-in person was a superadmin and passed the answer down as
 * a prop, so adding a button meant threading a boolean through three files,
 * and the component could only ask the one question the prop had already
 * answered.
 *
 * Nothing secret is in here. These are the person's own permissions, the same
 * names the catalogue publishes, and knowing one exists is not being granted
 * it.
 */
const PermissionContext = createContext<ReadonlySet<Permission>>(new Set());

export function PermissionProvider({
  permissions,
  children,
}: {
  /** Serialised from `session.permissions`; empty when nobody is signed in. */
  permissions: readonly Permission[];
  children: React.ReactNode;
}) {
  // Re-made only when the array identity changes, which is once per navigation.
  const value = useMemo(() => new Set<Permission>(permissions), [permissions]);
  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

/**
 * Whether the signed-in person holds `permission`.
 *
 * Call it at the top of a component, never inside a `.map` callback: it is a
 * hook. The usual shape is one `const canDelete = useCan("applicants.delete")`
 * beside the other state, used wherever the row renders.
 */
export function useCan(permission: Permission): boolean {
  return useContext(PermissionContext).has(permission);
}

/** The whole set, for a component that needs to ask several questions at once. */
export function usePermissions(): ReadonlySet<Permission> {
  return useContext(PermissionContext);
}
