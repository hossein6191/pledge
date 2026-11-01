// The route's own browser title, from the URL alone: no chain read, and a made-up id never reaches the title.
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = /^C?([1-9]\d{0,8})$/i.exec(id);
  return {
    title: m ? `Campaign C${m[1]}` : "Campaign",
    description: "One campaign's passbook: its tranches, the waiting panel, every reading with its fingerprint, and every pledge, release and refund.",
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
