import { ScannerSource } from "@exposurenexus/contracts/model/observation";

import type { ObservationSource } from "@exposurenexus/contracts/model/observation";

const observationSourceLabels: Record<ObservationSource, string> = {
  manual: "Manual",
  nuclei: "Nuclei",
  zap: "ZAP",
  semgrep: "Semgrep",
  bearer: "Bearer",
  checkov: "Checkov",
  kics: "KICS",
  trivy: "Trivy",
};

/** Every scanner, in the order pickers and filters list them. */
export const SCANNER_SOURCE_ORDER: ReadonlyArray<ScannerSource> = Object.values(ScannerSource);

/** Where an observation came from: "Manual" or a scanner's name, such as "KICS". */
export function formatObservationSource(source: ObservationSource): string {
  return observationSourceLabels[source];
}

/**
 * A scanner's display name, such as "Trivy". Historical ingestions may hold other text, which
 * shows as it is.
 */
export function formatScannerSource(source: string): string {
  return isScannerSource(source) ? observationSourceLabels[source] : source;
}

export function isScannerSource(source: string): source is ScannerSource {
  return SCANNER_SOURCE_ORDER.some((scanner) => scanner === source);
}
