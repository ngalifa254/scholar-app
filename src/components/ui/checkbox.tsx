"use client";

import * as React from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  /** Shows a dash instead of a tick: some of the rows below are selected. */
  indeterminate?: boolean;
}

/**
 * A native checkbox, styled. Built on `<input type="checkbox">` rather than a
 * Radix primitive so that it keeps the browser's own keyboard handling, label
 * association and screen-reader semantics for free.
 */
const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, indeterminate = false, checked, ...props }, forwardedRef) => {
    const innerRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(forwardedRef, () => innerRef.current as HTMLInputElement);

    // `indeterminate` is a property, not an attribute, so it has to be set here.
    React.useEffect(() => {
      if (innerRef.current) innerRef.current.indeterminate = indeterminate;
    }, [indeterminate]);

    return (
      <span className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center align-middle">
        <input
          ref={innerRef}
          type="checkbox"
          checked={indeterminate ? false : checked}
          className={cn(
            "peer h-4 w-4 cursor-pointer appearance-none rounded-sm border border-input bg-background transition-colors",
            "checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          {...props}
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute hidden h-3 w-3 text-primary-foreground peer-checked:block"
          strokeWidth={3}
        />
        <Minus
          aria-hidden="true"
          className="pointer-events-none absolute hidden h-3 w-3 text-primary-foreground peer-indeterminate:block"
          strokeWidth={3}
        />
      </span>
    );
  }
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
