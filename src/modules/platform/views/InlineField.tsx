import type { ReactNode } from "react";

export type InlineFieldSize = "sm" | "md";

/**
 * Underline (borderless) input shell. Single-line numeric and narrow-inline
 * inputs render as a bottom border only, with no 4-sided box; the shell
 * carries the line plus the focus / invalid / readonly / disabled states
 * while the wrapped input stays transparent and borderless. Numeric values
 * use tabular figures, with right alignment from the existing `num` marker
 * class. Sizes: default 36px row, `sm` for 32px table cells.
 */
export function InlineField({
  size = "md",
  prefix,
  suffix,
  invalid,
  as: Tag = "div",
  className,
  children,
}: {
  size?: InlineFieldSize;
  prefix?: ReactNode;
  suffix?: ReactNode;
  invalid?: boolean;
  as?: "div" | "label";
  className?: string;
  children: ReactNode;
}) {
  const sizeClass = size === "md" ? "" : ` inline-field--${size}`;
  const extra = className ? ` ${className}` : "";
  return (
    <Tag
      className={`inline-field${sizeClass}${extra}`}
      data-invalid={invalid ? "true" : undefined}
    >
      {prefix ? <span className="inline-field__affix">{prefix}</span> : null}
      {children}
      {suffix ? <span className="inline-field__affix">{suffix}</span> : null}
    </Tag>
  );
}
