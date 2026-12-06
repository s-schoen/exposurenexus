import { useQuery } from "@tanstack/react-query";
import {
  CircleDot,
  Clock3,
  FileText,
  FileType,
  HardDrive,
  ScanLine,
  TimerReset,
  UserRound,
} from "lucide-react";
import { useId } from "react";

import { DetailLayout } from "@/components/properties-panel/detail-layout.tsx";
import { DetailSection } from "@/components/properties-panel/detail-section.tsx";
import {
  PropertiesPanel,
  PropertyGroup,
  PropertyRow,
  PropertyValue,
} from "@/components/properties-panel/properties-panel.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip.tsx";
import { IngestionStatusLabel } from "@/features/imports/components/ingestion-status.tsx";
import { useIngestionStuck } from "@/features/imports/hooks/use-ingestion-stuck.ts";
import {
  describeIngestionFailure,
  formatFileSize,
  formatIngestionTitle,
} from "@/features/imports/lib/ingestion.ts";
import { formatScannerSource } from "@/features/imports/lib/scanner-source.ts";
import {
  UserAvatar,
  createListUsersQueryOptions,
  createUserProfileById,
  formatUserProfileReference,
} from "@/features/users";
import { formatDateTime } from "@/lib/format.ts";

import type { Ingestion, IngestionCounts } from "@exposurenexus/contracts/model/ingestion";
import type { ReactNode } from "react";

const NOT_RECORDED = "Not recorded";

function IngestionPropertiesPanel({ ingestion }: { ingestion: Ingestion }) {
  // Without `user:read` the creator falls back to the unknown-user label.
  const users = useQuery(createListUsersQueryOptions());
  const userProfileById = createUserProfileById(users.data);
  const creator = users.isPending ? undefined : (userProfileById.get(ingestion.createdBy) ?? null);
  const { importSource } = ingestion;

  return (
    <PropertiesPanel>
      <PropertyGroup>
        <PropertyRow icon={CircleDot} label="Status">
          <PropertyValue>
            <IngestionStatusLabel status={ingestion.status} />
          </PropertyValue>
        </PropertyRow>
        <PropertyRow icon={ScanLine} label="Scanner">
          <PropertyValue>{formatScannerSource(ingestion.source)}</PropertyValue>
        </PropertyRow>
        <PropertyRow icon={UserRound} label="Created by">
          <PropertyValue>
            <UserAvatar userId={ingestion.createdBy} user={creator} decorative />
            <span className="truncate">
              {users.isPending
                ? "…"
                : formatUserProfileReference(ingestion.createdBy, userProfileById)}
            </span>
          </PropertyValue>
        </PropertyRow>
        <PropertyRow icon={Clock3} label="Created">
          <PropertyValue>{formatDateTime(ingestion.createdAt)}</PropertyValue>
        </PropertyRow>
        <PropertyRow icon={TimerReset} label="Processed">
          <PropertyValue>
            {ingestion.processedAt ? (
              formatDateTime(ingestion.processedAt)
            ) : (
              <span className="text-muted-foreground">Not yet</span>
            )}
          </PropertyValue>
        </PropertyRow>
      </PropertyGroup>
      <PropertyGroup>
        <PropertyRow icon={FileText} label="File">
          <PropertyValue>
            {importSource ? (
              <span className="truncate">{importSource.originalFilename}</span>
            ) : (
              <span className="text-muted-foreground">{NOT_RECORDED}</span>
            )}
          </PropertyValue>
        </PropertyRow>
        {importSource && (
          <>
            <PropertyRow icon={HardDrive} label="Size">
              <PropertyValue>{formatFileSize(importSource.sizeBytes)}</PropertyValue>
            </PropertyRow>
            <PropertyRow icon={FileType} label="Type">
              <PropertyValue>
                {importSource.mimeType ? (
                  <span className="truncate font-mono text-xs">{importSource.mimeType}</span>
                ) : (
                  <span className="text-muted-foreground">Unknown</span>
                )}
              </PropertyValue>
            </PropertyRow>
          </>
        )}
      </PropertyGroup>
    </PropertiesPanel>
  );
}

interface CountRowProps {
  label: string;
  /** What the count means, shown on hover or focus of the label. */
  hint: string;
  value: number;
  /** A muted note after the value, such as how many updated findings were reopened. */
  note?: ReactNode;
}

function CountRow({ label, hint, value, note }: CountRowProps) {
  const labelId = useId();

  return (
    <div className="flex min-h-9 items-center justify-between gap-4 border-b border-border last:border-b-0">
      <dt id={labelId} className="min-w-0 text-13 text-muted-foreground">
        <Tooltip>
          <TooltipTrigger>
            <span className="cursor-help text-left underline decoration-border-strong decoration-dotted underline-offset-4">
              {label}
            </span>
          </TooltipTrigger>
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
      </dt>
      <dd
        aria-labelledby={labelId}
        className="flex shrink-0 items-baseline gap-1.5 text-13 text-foreground tabular-nums"
      >
        {value}
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

function CountGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <DetailSection title={title}>
      <dl aria-label={title} className="flex flex-col">
        {children}
      </dl>
    </DetailSection>
  );
}

function IngestionCountSections({ counts }: { counts: IngestionCounts }) {
  return (
    <>
      <CountGroup title="Findings">
        <CountRow label="New" hint="Findings this import created." value={counts.createdFindings} />
        <CountRow
          label="Updated"
          hint="Existing findings that received observations from this import, reopened ones included."
          value={counts.updatedFindings}
          note={`${counts.reopenedFindings} reopened`}
        />
      </CountGroup>
      <CountGroup title="Records">
        <CountRow
          label="Candidates"
          hint="Scan records that reached asset and finding matching."
          value={counts.candidates}
        />
        <CountRow
          label="Recorded as observations"
          hint="Candidates recorded as observations, on new or existing findings."
          value={counts.observations}
        />
        <CountRow
          label="Couldn't match an asset"
          hint="Couldn't match an asset: it was unclear which asset the scan record belongs to, so it wasn't recorded."
          value={counts.unresolvedAssets}
        />
        <CountRow
          label="Couldn't match a finding"
          hint="Couldn't match a finding: the scan record matched an asset, but it was unclear which finding it belongs to."
          value={counts.unresolvedFindings}
        />
        <CountRow
          label="Skipped (invalid data)"
          hint="Scan records dropped because their identifiers were invalid. Skipped records aren't part of the candidates."
          value={counts.skipped}
        />
      </CountGroup>
    </>
  );
}

function IngestionResult({ ingestion }: { ingestion: Ingestion }) {
  const stuck = useIngestionStuck(ingestion);

  switch (ingestion.status) {
    case "pending":
      return (
        <DetailSection title="Result">
          <p className="text-13 text-foreground-secondary">Processing…</p>
          {stuck && (
            <p className="mt-1 text-13 text-muted-foreground">
              Still waiting to be processed. If this doesn't change, check that the worker is
              running.
            </p>
          )}
        </DetailSection>
      );
    case "failed": {
      const failure = describeIngestionFailure(ingestion);
      return (
        <DetailSection title="Result">
          <p className="text-13 text-foreground">{failure.message}</p>
          {failure.unknownCode && (
            <p className="mt-1 text-13 text-muted-foreground">
              Code: <span className="font-mono text-xs">{failure.unknownCode}</span>
            </p>
          )}
        </DetailSection>
      );
    }
    case "completed":
      return ingestion.counts ? (
        <IngestionCountSections counts={ingestion.counts} />
      ) : (
        <DetailSection title="Result">
          <p className="text-13 text-subtle-foreground">{NOT_RECORDED}</p>
        </DetailSection>
      );
  }
}

export function IngestionDetailContent({ ingestion }: { ingestion: Ingestion }) {
  return (
    <DetailLayout
      header={
        <h2 className="text-2xl leading-tight font-semibold break-words text-foreground">
          {formatIngestionTitle(ingestion)}
        </h2>
      }
      panel={<IngestionPropertiesPanel ingestion={ingestion} />}
    >
      <IngestionResult ingestion={ingestion} />
    </DetailLayout>
  );
}
