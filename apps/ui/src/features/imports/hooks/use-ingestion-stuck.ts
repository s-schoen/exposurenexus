import { useEffect, useState } from "react";

import { getIngestionStuckAt } from "@/features/imports/lib/ingestion.ts";

import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

/**
 * Whether a pending ingestion has waited longer than the stuck threshold. It turns true on its own
 * once the threshold passes while the page is open.
 */
export function useIngestionStuck(ingestion: Pick<Ingestion, "status" | "createdAt">): boolean {
  const stuckAt = getIngestionStuckAt(ingestion);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (stuckAt === null) {
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), Math.max(stuckAt - Date.now(), 0) + 1);
    return () => clearTimeout(timer);
  }, [stuckAt]);

  return stuckAt !== null && now > stuckAt;
}
