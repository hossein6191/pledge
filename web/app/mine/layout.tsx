import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "My pledges",
  description: "Every campaign this address backed, with what it pledged and its refund; the campaigns it opened; and its claim credit.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
