"use client";

import { useParams } from "next/navigation";

import { CampaignView } from "@/components/campaign-view";
import { parseCampaignId } from "@/lib/rules";

export default function CampaignPage() {
  const params = useParams<{ id: string }>();
  const id = parseCampaignId(String(params?.id ?? ""));
  if (!id)
    return (
      <div className="leaf p-5">
        <h1 className="text-2xl">Not a campaign id</h1>
        <p className="mt-2 text-ink-2">A campaign id is C followed by its number, such as C4.</p>
      </div>
    );
  return <CampaignView key={id} id={id} />;
}
