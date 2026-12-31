"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One titled group of fields inside a form.
 *
 * It replaces the `Card` / `CardHeader` / `CardContent` trio in the long
 * applicant forms. Same look -- an `<h2>` over a hairline rule, no border and
 * no shadow -- but it is a real `<section>` with its heading as the accessible
 * name, and it can fold.
 *
 * `collapsible` sections open when they hold something and close when they do
 * not, which is the caller's judgement, not this component's: pass
 * `defaultOpen`. The open state lives here, but **the fields' values do not**,
 * so folding a section can never drop an edit -- the form state is the parent's
 * and the closed body is simply not rendered.
 */
export function FormSection({
  title,
  description,
  aside,
  collapsible = false,
  defaultOpen = true,
  children,
  className,
}: {
  title: string;
  /** One short line under the heading. Not a paragraph: keep it to a line. */
  description?: React.ReactNode;
  /** Shown beside the heading, for a live count or a note. */
  aside?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = React.useId();
  const bodyId = `${id}-body`;

  const heading = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="text-lg font-bold leading-tight">{title}</h2>
        {aside}
      </div>
      {description && (
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  );

  return (
    <section aria-labelledby={id} className={className}>
      {collapsible ? (
        <button
          type="button"
          id={id}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-start justify-between gap-3 border-b border-border pb-2.5 pt-2 text-left rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {heading}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-180"
            )}
          />
        </button>
      ) : (
        <div id={id} className="border-b border-border pb-2.5 pt-2">
          {heading}
        </div>
      )}
      {open && (
        <div id={bodyId} className="pt-3">
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * The form grid: two columns up to `lg`, three from it.
 *
 * Two on a phone, not one. That is the house rule -- see "Mobile behaviour" in
 * docs/design-system.md -- and it is the right one: a first name and a last
 * name beside each other cost one row instead of two and neither is cramped by
 * it. A field that genuinely needs the width says so with `FIELD_WIDE` or a
 * `col-span-2` of its own, rather than the grid giving up and stacking
 * everything.
 *
 * The gaps are a notch tighter than the page's own rhythm because a grid of
 * 40px controls reads as a block, not as a list.
 */
export const FORM_GRID = "grid grid-cols-2 gap-x-3 gap-y-2.5 lg:grid-cols-3";

/**
 * A field too long to sit in half a *phone's* width -- an email address, a
 * list of family situations -- but happy in half a tablet's and a third of a
 * desktop's. Only the phone gives it the whole row.
 */
export const FIELD_WIDE = "col-span-2 sm:col-span-1";

/** A `Label` and its control. */
export function Field({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("space-y-1.5", className)}>{children}</div>;
}
