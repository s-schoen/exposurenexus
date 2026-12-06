import { CircleCheck, CircleDashed, CircleX } from "lucide-react";

import { formatIngestionStatus } from "@/features/imports/lib/ingestion.ts";
import { cn } from "@/lib/utils.ts";

import type { IngestionStatus } from "@exposurenexus/contracts/model/ingestion";

const ingestionStatusIcons = {
  pending: CircleDashed,
  completed: CircleCheck,
  failed: CircleX,
} as const;

const ingestionStatusIconClassNames = {
  pending: "text-info",
  completed: "text-success",
  failed: "text-destructive",
} as const;

interface IngestionStatusIconProps {
  status: IngestionStatus;
  /** Hides the icon from assistive technology when a label sits next to it. */
  decorative?: boolean;
}

export function IngestionStatusIcon({ status, decorative = false }: IngestionStatusIconProps) {
  const Icon = ingestionStatusIcons[status];

  return (
    <Icon
      strokeWidth={1.5}
      className={cn("size-4 shrink-0", ingestionStatusIconClassNames[status])}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : formatIngestionStatus(status)}
    />
  );
}

/** Status icon and name, for property values and pickers; the parent's flex gap spaces them. */
export function IngestionStatusLabel({ status }: { status: IngestionStatus }) {
  return (
    <>
      <IngestionStatusIcon status={status} decorative />
      {formatIngestionStatus(status)}
    </>
  );
}
