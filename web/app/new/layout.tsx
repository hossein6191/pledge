import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Open a campaign",
  description: "Open a campaign: up to four milestones with their shares and dues, a goal, a pledging window and a grace, with suggestions for every field.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
