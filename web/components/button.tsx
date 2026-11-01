// The site's one button: a rectangle framed in a thin guilloche rope, pressed in like an engraving.
// "note" is banknote green (the main action), "plain" is paper, "maroon" is for missing and refunding.

import Link from "next/link";
import * as React from "react";

import { cx } from "@/lib/cx";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "note" | "plain" | "maroon";
  size?: "md" | "sm";
  block?: boolean;
  icon?: React.ReactNode;
};

export function Btn({ variant = "note", size = "md", block, icon, className, children, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={cx("btn", variant === "plain" && "btn-plain", variant === "maroon" && "btn-maroon", size === "sm" && "btn-sm", block && "btn-block", className)}
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

/** A link dressed as the button. */
export function BtnLink({ href, variant = "note", size = "md", className, children }: { href: string; variant?: "note" | "plain" | "maroon"; size?: "md" | "sm"; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cx("btn no-underline", variant === "plain" && "btn-plain", variant === "maroon" && "btn-maroon", size === "sm" && "btn-sm", className)}>
      {children}
    </Link>
  );
}
