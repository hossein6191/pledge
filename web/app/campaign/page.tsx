"use client";

// The demo campaign: the newest Lantern Bay field guide the demo creator opened, with the way to try it
// with one wallet, and a fresh one opened on request once the last has stopped taking pledges.

import * as React from "react";

import { Btn } from "@/components/button";
import { CampaignView } from "@/components/campaign-view";
import { Loading } from "@/components/read-state";
import { TxRail } from "@/components/tx-rail";
import { useDemoStatus } from "@/components/use-demo";
import { useTx } from "@/components/use-tx";
import { WaitPanel } from "@/components/wait-panel";
import { isMock, openedCampaign, requestDemoOpen } from "@/lib/chain";
import { DEMO_TIMES } from "@/lib/demo-creator";
import { span } from "@/lib/format";
import { demoGuide } from "@/lib/guide";

const HOW = [
  `Pledge to the campaign while it takes pledges (${span(DEMO_TIMES.pledgeWindow)}). Its goal is 0.5 GEN, so one wallet can fund it alone.`,
  "Once pledging closes, press the creator's posts. The progress post reads as not delivered and burns a claim fee into your refund pool; the finished manuscript reads as delivered and pays the creator 40%.",
  "Then choose: post the print run and the shipping to see the campaign complete, or post the tote bag twice and mark milestone 2 missed to take your 60% back with the burned fees.",
];

export default function DemoCampaignPage() {
  const { status, refresh } = useDemoStatus();
  const tx = useTx(() => refresh());
  const [asking, setAsking] = React.useState<{ failed?: string } | null>(null);
  const [opened, setOpened] = React.useState("");

  const open = async () => {
    setAsking({});
    const answer = await requestDemoOpen();
    if (!answer.ok) {
      setAsking({ failed: answer.reason });
      return;
    }
    setAsking(null);
    tx.track(answer.hash, { fn: "open_campaign", args: [] });
  };

  if (!status) return <Loading label="Asking the demo creator…" />;
  const campaign = opened || status.campaign;
  const canOpen = (status.online || isMock) && status.phase !== "pledging" && !(tx.hash && !tx.final);

  return (
    <div className="space-y-6">
      <section className="leaf p-4 sm:p-5">
        <p className="kicker">Try it with one wallet</p>
        <h1 className="mt-1 text-[28px] sm:text-[34px]">The Lantern Bay field guide</h1>
        <p className="mt-2 max-w-[46rem] text-ink-2">
          A fictional pocket guide to the birds of a fictional coast. The demo creator runs it with its own key and its own update pages, pinned to one commit so every validator reads the same
          bytes. You are the backer.
        </p>
        <ol className="mt-3 space-y-1.5 text-[15px]">
          {HOW.map((h, i) => (
            <li key={i} className="grid grid-cols-[1.6rem_minmax(0,1fr)] gap-x-2">
              <span className="fig text-green">{i + 1}</span>
              <span>{h}</span>
            </li>
          ))}
        </ol>
        {!status.online && !isMock && <p className="mt-3 text-sm text-maroon">The demo creator is offline: {status.reason}. Every campaign can still be read, and anyone may still pledge, mark missed or take a refund.</p>}
        {canOpen && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-rule pt-3">
            <Btn disabled={!!asking && !asking.failed} onClick={() => void open()}>
              Open a fresh demo campaign
            </Btn>
            <span className="text-sm text-ink-2">{status.campaign ? `${status.campaign} has stopped taking pledges.` : "No demo campaign is open yet."} A fresh one takes pledges for {span(DEMO_TIMES.pledgeWindow)}.</span>
          </div>
        )}
        {asking && !asking.failed && <WaitPanel className="mt-3" guide={demoGuide({ state: "asking", what: "open a fresh Lantern Bay field guide", heldAtto: "0", mock: isMock })} />}
        {asking?.failed && <WaitPanel className="mt-3" guide={demoGuide({ state: "failed", what: "", heldAtto: "0", reason: asking.failed })} />}
        {tx.hash && (
          <TxRail
            className="mt-3"
            hash={tx.hash}
            label="The demo creator opens a fresh Lantern Bay field guide"
            onDone={(s) => {
              tx.onDone(s);
              const id = openedCampaign(s);
              if (id) setOpened(id);
            }}
          />
        )}
      </section>
      {campaign ? <CampaignView key={campaign} id={campaign} /> : <p className="leaf-plain p-4 text-ink-2">No demo campaign has been opened on this contract yet.</p>}
    </div>
  );
}

