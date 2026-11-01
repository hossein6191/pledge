import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ledger",
  description: "The contract's totals and every campaign, newest first: what was raised, released, refunded and is still held.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
