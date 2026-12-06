import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { INGESTION_POLL_INTERVAL_MS } from "@/features/imports/queries/ingestions.ts";
import {
  SEED_INGESTIONS,
  SEED_USERS,
  buildIngestion,
  buildIngestionCounts,
} from "@/mocks/fixtures/index.ts";
import { expectConsoleLog } from "@/test/console.ts";
import { db, mockApiError, recordApiRequests } from "@/test/msw.ts";
import { renderApp } from "@/test/render-app.tsx";

// Whole-app tests: real router, queries and polling against the MSW mock API.

const [STUCK_TRIVY, FAILED_SEMGREP, COMPLETED_KICS, , LEGACY] = SEED_INGESTIONS;
const STUCK_HINT = /Still waiting to be processed/;
const POLL_TIMEOUT = { timeout: INGESTION_POLL_INTERVAL_MS * 2 + 1000 };

function rows() {
  return within(screen.getByRole("list", { name: "Imports" })).getAllByRole("listitem");
}

function rowFor(title: string) {
  return screen.getByRole("link", { name: title }).closest("li")!;
}

function count(label: string) {
  return screen.getByRole("definition", { name: label });
}

/** A pending ingestion created just now, so it isn't stuck yet. */
function insertFreshPendingIngestion() {
  const ingestion = buildIngestion({ source: "zap", createdAt: new Date() });
  db.ingestions.insert(ingestion);
  return ingestion;
}

function completeIngestion(id: string) {
  db.ingestions.update(id, {
    status: "completed",
    processedAt: new Date(),
    counts: buildIngestionCounts({ observations: 5, createdFindings: 4, updatedFindings: 1 }),
  });
}

describe("imports list", () => {
  it("lists every import newest first with what it did", async () => {
    renderApp({ path: "/imports" });

    await screen.findByRole("list", { name: "Imports" });
    expect(rows().map((row) => within(row).getAllByRole("link")[0].textContent)).toEqual([
      "trivy-api-worker.json",
      "semgrep-results.txt",
      "kics-terraform.json",
      "nuclei-web-01.jsonl",
      "legacy-tool import",
    ]);
    expect(screen.getByRole("link", { name: "kics-terraform.json" })).toHaveAttribute(
      "href",
      `/imports/${COMPLETED_KICS.id}`,
    );

    const kics = rowFor("kics-terraform.json");
    expect(within(kics).getByTitle("Outcome")).toHaveTextContent(
      "10 new · 6 updated· 12 unresolved",
    );
    expect(within(kics).getByTitle("Scanner")).toHaveTextContent("KICS");
    expect(within(kics).getByTitle("Size")).toHaveTextContent("48 KB");
    expect(within(kics).getByRole("img", { name: "Completed" })).toBeInTheDocument();

    const trivy = rowFor("trivy-api-worker.json");
    expect(within(trivy).getByTitle("Outcome")).toHaveTextContent("Processing…");
    await waitFor(() =>
      expect(within(trivy).getByTitle("Created by")).toHaveTextContent(SEED_USERS[1].displayName),
    );
    expect(within(rowFor("semgrep-results.txt")).getByTitle("Outcome")).toHaveTextContent(
      "Couldn't read file",
    );
    const legacy = rowFor("legacy-tool import");
    expect(within(legacy).getByTitle("Outcome")).toHaveTextContent("—");
    expect(within(legacy).getByTitle("Scanner")).toHaveTextContent("legacy-tool");
    expect(within(legacy).queryByTitle("Size")).not.toBeInTheDocument();
  });

  it("filters by status from the URL", async () => {
    renderApp({ path: "/imports?status=failed" });

    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowFor("semgrep-results.txt")).toBeVisible();
  });

  it("filters by scanner, offering raw scanner values next to the known ones", async () => {
    const { router, user } = renderApp({ path: "/imports" });

    await user.click(await screen.findByRole("button", { name: "Filters" }));
    expect(await screen.findByRole("option", { name: "Trivy" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "legacy-tool" }));

    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ source: "legacy-tool" }),
    );
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rowFor("legacy-tool import")).toBeVisible();
  });

  it("says there are no imports yet", async () => {
    renderApp({ path: "/imports", scenario: "empty" });

    expect(await screen.findByText("No imports yet.")).toBeVisible();
  });

  it("updates a pending row without a reload and stops polling once nothing is pending", async () => {
    // The stuck seed import would keep the list polling.
    db.ingestions.remove(STUCK_TRIVY.id);
    const pending = insertFreshPendingIngestion();
    renderApp({ path: "/imports" });

    const title = pending.importSource!.originalFilename;
    await screen.findByRole("link", { name: title });
    expect(within(rowFor(title)).getByTitle("Outcome")).toHaveTextContent("Processing…");
    completeIngestion(pending.id);

    await waitFor(
      () => expect(within(rowFor(title)).getByTitle("Outcome")).toHaveTextContent("4 new"),
      POLL_TIMEOUT,
    );
    const requests = recordApiRequests();
    await new Promise((resolve) => setTimeout(resolve, INGESTION_POLL_INTERVAL_MS + 500));
    expect(requests).not.toContain("GET /api/ingestions");
  });

  it("shows the permission error on a 403", async () => {
    expectConsoleLog("Error in route match");
    mockApiError("get", "/ingestions", 403, "Forbidden");
    renderApp({ path: "/imports" });

    expect(await screen.findByText("You don't have permission to view this.")).toBeVisible();
  });
});

describe("import detail", () => {
  it("shows a completed import's properties and counts, with what each count means", async () => {
    const { user } = renderApp({ path: `/imports/${COMPLETED_KICS.id}` });

    expect(
      await screen.findByRole("heading", { level: 1, name: "kics-terraform.json" }),
    ).toBeVisible();
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getByRole("link", { name: "Imports" })).toHaveAttribute(
      "href",
      "/imports",
    );
    expect(screen.getByText("Completed")).toBeVisible();
    expect(screen.getByText("48 KB")).toBeVisible();
    expect(screen.getByText("application/json")).toBeVisible();

    expect(count("New")).toHaveTextContent("10");
    expect(count("Updated")).toHaveTextContent("62 reopened");
    expect(count("Candidates")).toHaveTextContent("42");
    expect(count("Recorded as observations")).toHaveTextContent("30");
    expect(count("Couldn't match an asset")).toHaveTextContent("8");
    expect(count("Couldn't match a finding")).toHaveTextContent("4");
    expect(count("Skipped (invalid data)")).toHaveTextContent("3");
    expect(screen.queryByText(/unresolved/)).not.toBeInTheDocument();

    await user.hover(screen.getByText("Couldn't match a finding"));
    expect(
      await screen.findByText(/it was unclear which finding it belongs to/),
    ).toBeInTheDocument();
  });

  it("shows a legacy import as not recorded, titled after its scanner", async () => {
    renderApp({ path: `/imports/${LEGACY.id}` });

    expect(
      await screen.findByRole("heading", { level: 1, name: "legacy-tool import" }),
    ).toBeVisible();
    expect(screen.getAllByText("Not recorded")).toHaveLength(2);
    expect(screen.queryByRole("definition", { name: "New" })).not.toBeInTheDocument();
  });

  it("explains a parse failure with the scanner's name", async () => {
    renderApp({ path: `/imports/${FAILED_SEMGREP.id}` });

    expect(await screen.findByText("The file couldn't be read as Semgrep output.")).toBeVisible();
  });

  it("shows an unknown failure code next to a generic sentence", async () => {
    const failed = buildIngestion({
      status: "failed",
      failureCode: "ingestion.storage_unavailable",
      processedAt: new Date(),
    });
    db.ingestions.insert(failed);
    renderApp({ path: `/imports/${failed.id}` });

    expect(await screen.findByText("The import failed for an unexpected reason.")).toBeVisible();
    expect(screen.getByText("ingestion.storage_unavailable")).toBeVisible();
  });

  it("hints at the worker once an import has been pending for more than ten minutes", async () => {
    renderApp({ path: `/imports/${STUCK_TRIVY.id}` });

    expect(await screen.findByText(STUCK_HINT)).toBeVisible();
  });

  it("updates a pending import to completed without a reload, without a stuck hint", async () => {
    const pending = insertFreshPendingIngestion();
    renderApp({ path: `/imports/${pending.id}` });

    expect(await screen.findByText("Processing…")).toBeVisible();
    expect(screen.queryByText(STUCK_HINT)).not.toBeInTheDocument();
    completeIngestion(pending.id);

    await waitFor(() => expect(count("New")).toHaveTextContent("4"), POLL_TIMEOUT);
    expect(screen.queryByText("Processing…")).not.toBeInTheDocument();
  });

  it("shows a missing import as not found", async () => {
    mockApiError("get", "/ingestions/:id", 404, "Ingestion does not exist");
    renderApp({ path: `/imports/${buildIngestion().id}` });

    expect(await screen.findByText("This import doesn't exist or was deleted.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to imports" })).toHaveAttribute(
      "href",
      "/imports",
    );
  });

  it("shows the permission error on a 403", async () => {
    expectConsoleLog("Error in route match");
    mockApiError("get", "/ingestions/:id", 403, "Forbidden");
    renderApp({ path: `/imports/${COMPLETED_KICS.id}` });

    expect(await screen.findByText("You don't have permission to view this.")).toBeVisible();
  });
});

describe("import peek", () => {
  it("opens from a row and updates a pending import without a reload", async () => {
    db.ingestions.remove(STUCK_TRIVY.id);
    const pending = insertFreshPendingIngestion();
    const { router, user } = renderApp({ path: "/imports" });

    await user.click(await screen.findByText(pending.importSource!.originalFilename));
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ selected: pending.id }),
    );
    const peek = await screen.findByRole("dialog", { name: "Import details" });
    expect(await within(peek).findByText("Processing…")).toBeVisible();

    completeIngestion(pending.id);

    await waitFor(
      () => expect(within(peek).getByRole("definition", { name: "New" })).toHaveTextContent("4"),
      POLL_TIMEOUT,
    );
  });
});
