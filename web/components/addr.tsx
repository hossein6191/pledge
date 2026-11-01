// An address, shortened, linked to the explorer; "you" when it is the viewer's own.

import { addressUrl, isMock } from "@/lib/chain";
import { shortAddress } from "@/lib/format";

export function Addr({ address, me, className }: { address: string; me?: string; className?: string }) {
  const mine = !!me && address.toLowerCase() === me.toLowerCase();
  if (!address) return <span className={className}>—</span>;
  if (isMock)
    return (
      <span className={"fig " + (className ?? "")} title={address}>
        {mine ? "you" : shortAddress(address)}
      </span>
    );
  return (
    <a href={addressUrl(address)} target="_blank" rel="noreferrer" className={"fig link " + (className ?? "")} title={address}>
      {mine ? "you" : shortAddress(address)}
    </a>
  );
}
