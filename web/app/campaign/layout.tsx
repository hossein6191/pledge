import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "The demo campaign",
  description:
    "The Lantern Bay field guide: pledge with one wallet, press the creator's posts, watch each update read on the live web, and follow the money in the passbook through delivery, miss and refund.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
