"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
}

const DISMISS_AFTER_MS = 7000;

/**
 * Local toast state for one page. Deliberately not a React context: each list
 * owns its own toasts, so no provider has to be threaded through the layout.
 */
export function useToasts() {
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const nextId = React.useRef(1);
  const timers = React.useRef<number[]>([]);

  React.useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const dismissToast = React.useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = React.useCallback(
    (message: string, tone: ToastTone = "success") => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, tone, message }]);
      timers.current.push(
        window.setTimeout(() => {
          setToasts((current) => current.filter((toast) => toast.id !== id));
        }, DISMISS_AFTER_MS)
      );
      return id;
    },
    []
  );

  return { toasts, pushToast, dismissToast };
}

const TONE_STYLES: Record<ToastTone, { className: string; Icon: typeof Info }> = {
  success: { className: "border-primary/30 bg-leaf-soft text-foreground", Icon: CheckCircle2 },
  error: { className: "border-destructive/30 bg-brick-soft text-foreground", Icon: AlertTriangle },
  info: { className: "border-sky/30 bg-sky-soft text-foreground", Icon: Info },
};

/**
 * Renders the toasts bottom-right. The region is a polite live region, so a
 * screen reader announces each result without stealing focus.
 */
export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const { className, Icon } = TONE_STYLES[toast.tone];
        return (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-md border px-3.5 py-3 text-sm shadow-lg",
              className
            )}
          >
            <Icon aria-hidden="true" className="mt-px h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="-m-1 shrink-0 cursor-pointer rounded-sm p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
