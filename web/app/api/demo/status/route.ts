// GET /api/demo/status: whether the demo creator can act now, its public address, its newest demo
// campaign with that campaign's phase and pledging deadline, and exactly why not when it cannot: "no key
// set", "the key set is not a 0x private key of 64 hex characters", "the contract is not deployed yet",
// the update pages not pinned to a commit (or the repository unknown), Studio's RPC not answering, or no
// GEN on its account. `updates` says whether its update prefix can be built, and `updatesReason` why
// not. The key itself is never echoed.

import { demoStatusNow } from "@/lib/demo-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A balance read (perhaps a faucet payment) and a read of campaigns_of, retried while Studio is slow.
export const maxDuration = 60;

export async function GET() {
  return Response.json(await demoStatusNow(), { headers: { "cache-control": "no-store" } });
}
