import { BtnLink } from "@/components/button";

export default function NotFound() {
  return (
    <div className="leaf mx-auto max-w-xl p-6">
      <p className="kicker">Page not found</p>
      <h1 className="mt-1 text-3xl">No such page in this passbook</h1>
      <p className="mt-2 text-ink-2">The address does not name a page of this site. The demo campaign is a good place to start.</p>
      <BtnLink href="/campaign" className="mt-4">
        Open the demo campaign
      </BtnLink>
    </div>
  );
}
