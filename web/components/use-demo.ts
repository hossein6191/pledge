"use client";

// Whether the demo creator can act right now, its newest demo campaign and where that stands, and exactly
// why not (null while asking). `refresh` asks again, past the cache, after the demo creator opened a
// campaign; in mock mode it is asked again whenever the in-memory contract moves.

import * as React from "react";

import { useLocal } from "@/components/use-local";
import { chainVersion, forgetDemoStatus, readDemoStatus } from "@/lib/chain";
import type { DemoStatus } from "@/lib/types";

export function useDemoStatus(): { status: DemoStatus | null; refresh: () => void } {
  const [status, setStatus] = React.useState<DemoStatus | null>(null);
  const [tick, setTick] = React.useState(0);
  const version = useLocal(chainVersion, 0);
  React.useEffect(() => {
    let live = true;
    void readDemoStatus({ fresh: tick > 0 || version > 0 }).then((s) => {
      if (live) setStatus(s);
    });
    return () => {
      live = false;
    };
  }, [tick, version]);
  const refresh = React.useCallback(() => {
    forgetDemoStatus();
    setTick((t) => t + 1);
  }, []);
  return { status, refresh };
}
