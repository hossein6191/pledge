"use client";

// Every page's frame: the header with its guilloche band, the mark, the pages and the wallet; the demo
// bar in mock mode; the wrong-chain banner; and the footer with the contract and the source.

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { Guilloche } from "@/components/guilloche";
import { Logo } from "@/components/logo";
import { MockBar } from "@/components/mock-bar";
import { WalletButton, WrongChainBanner } from "@/components/wallet";
import { addressUrl, contractInUse, isMock } from "@/lib/chain";
import { REPO_URL, SITE_NAME } from "@/lib/config";
import { cx } from "@/lib/cx";
import { shortAddress } from "@/lib/format";

const NAV = [
  { href: "/campaign", label: "Demo campaign" },
  { href: "/new", label: "Open one" },
  { href: "/mine", label: "My pledges" },
  { href: "/ledger", label: "Ledger" },
  { href: "/how", label: "How it works" },
];

export function AppFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const contract = contractInUse();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="relative overflow-hidden border-b-[3px] border-double border-green bg-card">
        <div className="pointer-events-none absolute inset-0">
          <Guilloche id="header-band" opacity={0.3} />
        </div>
        <div className="relative mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5 bg-card/80 pr-2 no-underline" aria-label={`${SITE_NAME}, home`}>
            <Logo size={40} />
            <span className="flex flex-col leading-none">
              <span className="font-serif text-[27px] font-semibold text-green-deep">{SITE_NAME}</span>
              <span className="kicker mt-0.5 text-[10px]">a backers&apos; passbook</span>
            </span>
          </Link>
          <nav aria-label="Pages" className="order-3 w-full sm:order-none sm:w-auto">
            <ul className="flex flex-wrap gap-x-1 gap-y-1 text-[14.5px]">
              {NAV.map((n) => {
                const on = path === n.href || (n.href === "/campaign" && path.startsWith("/campaign"));
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      aria-current={on ? "page" : undefined}
                      className={cx("inline-block bg-card/85 px-2 py-1.5 no-underline hover:text-green-deep", on ? "border-b-[3px] border-double border-green font-bold text-green-deep" : "text-ink-2")}
                    >
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="ml-auto min-w-0">{isMock ? <span className="kicker bg-card/85 px-1.5 py-1 text-sepia">demo build</span> : <WalletButton />}</div>
        </div>
      </header>
      {isMock && <MockBar />}
      <WrongChainBanner />
      <main id="main" className="mx-auto w-full max-w-[1120px] flex-1 px-4 pt-6 pb-16">
        {children}
      </main>
      <footer className="border-t-[3px] border-double border-green bg-card">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-1.5 px-4 py-5 text-sm text-ink-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
          <span>
            <strong className="font-serif text-ink">{SITE_NAME}</strong>, an Intelligent Contract on GenLayer Studio (chain 61999).
          </span>
          {contract ? (
            isMock ? (
              <span>
                Contract <span className="fig">{shortAddress(contract)}</span> (in memory)
              </span>
            ) : (
              <a className="link" href={addressUrl(contract)} target="_blank" rel="noreferrer">
                Contract <span className="fig">{shortAddress(contract)}</span> ↗
              </a>
            )
          ) : (
            <span>The contract is not deployed yet.</span>
          )}
          {REPO_URL && (
            <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">
              Source ↗
            </a>
          )}
          <span className="sm:ml-auto">Every name on this site is fictional; GEN here is test money.</span>
        </div>
      </footer>
    </div>
  );
}
