// POST /api/demo/claim {campaign, update}: the demo creator claims ONE of its fixed update pages
// ("m1-progress", "m1-done", "m2-wrong", "m2-done" or "m3-done", below the campaign's pinned prefix)
// for the next milestone of one of its own demo campaigns, after depositing claim credit when it cannot
// pay one fee. The update is a key into that list; no text from the visitor is ever signed. One claim at
// a time per campaign, rate-limited; answers the transaction hash (with "fn": "claim", or "deposit"
// when the top-up is still landing) or why not. Nothing here ever logs or returns the key.

import { UPDATE_KEYS, isUpdateKey } from "@/lib/demo-creator";
import { sendClaim } from "@/lib/demo-server";
import { parseCampaignId } from "@/lib/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Two reads (retried while Studio is slow), perhaps a deposit and the wait for it, and one signature.
export const maxDuration = 60;

const noStore = { "cache-control": "no-store" };

export async function POST(request: Request) {
  let id = "";
  let update = "";
  try {
    const text = await request.text();
    if (text.length > 200) throw new Error("too long");
    const body = JSON.parse(text) as { campaign?: unknown; update?: unknown };
    id = typeof body.campaign === "string" ? parseCampaignId(body.campaign) : "";
    update = typeof body.update === "string" && isUpdateKey(body.update) ? body.update : "";
  } catch {
    id = "";
  }
  if (!id || !update) return Response.json({ ok: false, reason: `send {"campaign": "C1", "update": one of ${UPDATE_KEYS.join(", ")}}` }, { status: 400, headers: noStore });
  const answer = await sendClaim(id, update);
  return Response.json(answer.body, { status: answer.status, headers: noStore });
}
