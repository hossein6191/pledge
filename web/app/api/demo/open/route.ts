// POST /api/demo/open: the demo creator opens a fresh Lantern Bay field guide (pledges for 15 minutes,
// milestones due 10, 15 and 20 minutes after that, a 10-minute grace, a 0.5 GEN goal) when none of its
// demo campaigns is taking pledges. The body is ignored: nothing a visitor sends is signed. One opening
// a minute at most, one signature at a time; answers the transaction hash or why not. Nothing here ever
// logs or returns the key.

import { sendOpen } from "@/lib/demo-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Two reads (retried while Studio is slow), perhaps a faucet payment, and one signature.
export const maxDuration = 60;

export async function POST() {
  const answer = await sendOpen();
  return Response.json(answer.body, { status: answer.status, headers: { "cache-control": "no-store" } });
}
