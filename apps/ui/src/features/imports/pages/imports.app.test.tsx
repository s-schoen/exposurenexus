import { File as NodeFile } from "node:buffer";

import { builtInRoleIds } from "@exposurenexus/contracts/model/rbac";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished } from "vitest";

import { INGESTION_POLL_INTERVAL_MS } from "@/features/imports/queries/ingestions.ts";
import { APIError } from "@/lib/api-client.ts";
import {
  SEED_FINDINGS,
  SEED_INGESTIONS,
  SEED_USERS,
  buildAuthSession,
  buildIngestion,
  buildIngestionCounts,
  buildUser,
} from "@/mocks/fixtures/index.ts";
import { expectConsoleLog } from "@/test/console.ts";
import { db, holdApiResponses, mockApiError, recordApiRequests, server } from "@/test/msw.ts";
import { renderApp } from "@/test/render-app.tsx";

// Whole-app tests: real router, queries and polling against the MSW mock API.

const [STUCK_TRIVY, FAILED_SEMGREP, COMPLETED_KICS, , LEGACY] = SEED_INGESTIONS;
const STUCK_HINT = /Still waiting to be processed/;
const POLL_TIMEOUT = { timeout: INGESTION_POLL_INTERVAL_MS * 2 + 1000 };
const ROOT_CONTAINER = SEED_FINDINGS[2];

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

/** Waits long enough for a poll to have fetched again, if one were running. */
function waitPastPollInterval() {
  return new Promise((resolve) => setTimeout(resolve, INGESTION_POLL_INTERVAL_MS + 500));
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
    await waitPastPollInterval();
    expect(requests).not.toContain("GET /api/ingestions");
  });

  it("doesn't poll for an import that is already stuck", async () => {
    renderApp({ path: "/imports" });

    await screen.findByRole("list", { name: "Imports" });
    expect(within(rowFor("trivy-api-worker.json")).getByTitle("Outcome")).toHaveTextContent(
      "Processing…",
    );
    const requests = recordApiRequests();
    await waitPastPollInterval();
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

  it("doesn't poll an import that is already stuck", async () => {
    renderApp({ path: `/imports/${STUCK_TRIVY.id}` });

    expect(await screen.findByText(STUCK_HINT)).toBeVisible();
    const requests = recordApiRequests();
    await waitPastPollInterval();
    expect(requests).not.toContain(`GET /api/ingestions/${STUCK_TRIVY.id}`);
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

  it("refreshes the cached findings once a pending import completes", async () => {
    const pending = insertFreshPendingIngestion();
    // The import will add this finding.
    const added = db.findings.remove(ROOT_CONTAINER.id)!;
    const { router, user } = renderApp({ path: "/findings" });
    expect(await screen.findByRole("link", { name: SEED_FINDINGS[0].title })).toBeVisible();
    expect(screen.queryByRole("link", { name: added.title })).not.toBeInTheDocument();

    await router.navigate({ to: "/imports/$id", params: { id: pending.id } });
    expect(await screen.findByText("Processing…")).toBeVisible();
    db.findings.insert(added);
    completeIngestion(pending.id);
    await waitFor(() => expect(count("New")).toHaveTextContent("4"), POLL_TIMEOUT);

    await user.click(screen.getByRole("link", { name: "Findings" }));
    expect(await screen.findByRole("link", { name: added.title })).toBeVisible();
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

describe("importing a scan", () => {
  const REGISTER = "POST /api/findings/import";

  // Vitest can't send jsdom's File as a fetch body under jsdom 30; Node's File uploads the same way
  // a browser's does.
  function scanFile(name = "trivy-report.json", content = '{"Results":[]}') {
    return new NodeFile([content], name, { type: "application/json" }) as unknown as File;
  }

  async function openFromImportsHeader() {
    const view = renderApp({ path: "/imports" });
    await view.user.click(await screen.findByRole("button", { name: "Import scan" }));
    const dialog = await screen.findByRole("dialog", { name: "Import scan" });
    return { ...view, dialog };
  }

  async function fillIn(
    { user, dialog }: { user: ReturnType<typeof renderApp>["user"]; dialog: HTMLElement },
    file = scanFile(),
  ) {
    await user.click(within(dialog).getByRole("combobox", { name: "Scanner" }));
    await user.click(await screen.findByRole("option", { name: "Trivy" }));
    await user.upload(within(dialog).getByLabelText("File"), file);
  }

  function submitButton(dialog: HTMLElement) {
    return within(dialog).getByRole("button", { name: /Import scan|Uploading…/ });
  }

  function apiErrorLog(status: number) {
    return (args: ReadonlyArray<unknown>) =>
      args.some((arg) => arg instanceof APIError && arg.statusCode === status);
  }

  it.each([
    ["the Imports header", "/imports", "default", "header"],
    ["the Imports empty state", "/imports", "empty", "main"],
    ["the Findings header", "/findings", "default", "header"],
    ["the Findings empty state", "/findings", "empty", "list"],
  ] as const)("opens from %s", async (_, path, scenario, scope) => {
    const { user } = renderApp({ path, scenario });
    await screen.findByRole("heading", { level: 1 });

    const buttons = await screen.findAllByRole("button", { name: "Import scan" });
    const button =
      scope === "header"
        ? buttons.find((candidate) => candidate.closest("header"))
        : buttons.find((candidate) => !candidate.closest("header"));
    await user.click(button!);

    expect(await screen.findByRole("dialog", { name: "Import scan" })).toBeVisible();
  });

  it("registers and uploads the file, then opens the new import until it completes", async () => {
    const { dialog, router, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/imports\/[\w-]+$/));
    expect(screen.queryByRole("dialog", { name: "Import scan" })).not.toBeInTheDocument();
    const id = router.state.location.pathname.split("/").at(-1)!;
    expect(db.ingestions.get(id)).toMatchObject({
      source: "trivy",
      status: "pending",
      importSource: {
        originalFilename: "trivy-report.json",
        sizeBytes: 14,
        mimeType: "application/json",
      },
    });
    expect(
      await screen.findByRole("heading", { level: 1, name: "trivy-report.json" }),
    ).toBeVisible();
    await waitFor(() => expect(count("New")).toHaveTextContent("3"), { timeout: 6000 });
    expect(db.ingestions.get(id)?.status).toBe("completed");
  }, 10_000);

  it("asks for a scanner and a file without calling the API", async () => {
    const { dialog, user } = await openFromImportsHeader();
    const requests = recordApiRequests();

    await user.click(submitButton(dialog));

    expect(within(dialog).getByText("Choose the scanner that wrote the file.")).toBeVisible();
    expect(within(dialog).getByText("Choose a file to import.")).toBeVisible();
    expect(requests).toEqual([]);
  });

  it("keeps the first of several dropped files and says so", async () => {
    const { dialog } = await openFromImportsHeader();
    const zone = within(dialog).getByText("Drop a scan file or choose one").closest("label")!;
    const files = [scanFile("first.json"), scanFile("second.json")];

    // jsdom has no DataTransfer; a FileList-like array stands in for the dropped files.
    const fileList = Object.assign([...files], { item: (index: number) => files[index] ?? null });
    fireEvent.drop(zone, { dataTransfer: { files: fileList, types: ["Files"] } });

    expect(await within(dialog).findByText("first.json")).toBeVisible();
    expect(within(dialog).queryByText("second.json")).not.toBeInTheDocument();
    expect(
      within(dialog).getByText("Only the first file was kept. Import one file at a time."),
    ).toBeVisible();
  });

  it("shows the upload in progress, ignores Escape and aborts on Cancel", async () => {
    const upload = holdApiResponses("put", "/findings/import/:id/content");
    const uploads: Array<Request> = [];
    const listener = ({ request }: { request: Request }) => {
      if (request.method === "PUT") uploads.push(request);
    };
    server.events.on("request:start", listener);
    onTestFinished(() => server.events.removeListener("request:start", listener));
    const { dialog, router, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    expect(await within(dialog).findByRole("button", { name: /Uploading…/ })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(dialog).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(uploads).toHaveLength(1);
    expect(uploads[0].signal.aborted).toBe(true);
    upload.release();
    expect(router.state.location.pathname).toBe("/imports");
  });

  it("opens the new import without waiting for the Imports list to refresh", async () => {
    const { dialog, router, user } = await openFromImportsHeader();
    holdApiResponses("get", "/ingestions");
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/imports\/[\w-]+$/));
    expect(screen.queryByRole("dialog", { name: "Import scan" })).not.toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 1, name: "trivy-report.json" }),
    ).toBeVisible();
  });

  it("sends the user to the login page when the session has expired", async () => {
    // No pending import, so no poll reaches the expired session before the upload does.
    db.ingestions.remove(STUCK_TRIVY.id);
    const { dialog, router, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    // The server forgets the session: registration, and every request after it, gets a 401.
    db.session = null;
    expectConsoleLog(apiErrorLog(401));
    await user.click(submitButton(dialog));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toEqual({ redirect: "/imports" });
  });

  it("says the file is too large when registration answers 400, without uploading", async () => {
    mockApiError("post", "/findings/import", 400, "Import source requires valid metadata");
    const requests = recordApiRequests();
    const { dialog, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    expect(
      await within(dialog).findByText("This file is larger than the server's upload limit."),
    ).toBeVisible();
    expect(requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
  });

  it("says a viewer may not import scans, without uploading", async () => {
    const viewer = buildUser({ roleIds: [builtInRoleIds.viewer] });
    db.users.insert(viewer);
    db.session = buildAuthSession(viewer);
    expectConsoleLog(apiErrorLog(403));
    const requests = recordApiRequests();
    const { dialog, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    expect(
      await within(dialog).findByText("You don't have permission to import scans."),
    ).toBeVisible();
    expect(requests.filter((request) => request.startsWith("PUT"))).toEqual([]);
  });

  it("says a rejected upload wasn't imported, and a retry registers again", async () => {
    mockApiError("put", "/findings/import/:id/content", 400, "Bad upload");
    const requests = recordApiRequests();
    const { dialog, router, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    expect(
      await within(dialog).findByText("The file wasn't imported. You can try again."),
    ).toBeVisible();
    expect(db.ingestions.all().filter((ingestion) => ingestion.source === "trivy")).toHaveLength(
      SEED_INGESTIONS.filter((ingestion) => ingestion.source === "trivy").length,
    );

    server.resetHandlers();
    await user.click(submitButton(dialog));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/imports\/[\w-]+$/));
    expect(requests.filter((request) => request === REGISTER)).toHaveLength(2);
    expect(
      await screen.findByRole("heading", { level: 1, name: "trivy-report.json" }),
    ).toBeVisible();
  });

  it.each([
    ["a 5xx", () => mockApiError("put", "/findings/import/:id/content", 503, "Unavailable")],
    [
      "a network error",
      () => {
        expectConsoleLog((args) => args.some((arg) => arg instanceof TypeError));
        server.use(http.put("*/api/findings/import/:id/content", () => HttpResponse.error()));
      },
    ],
  ])("warns that the outcome of %s is unknown and links to Imports", async (_, fail) => {
    fail();
    const { dialog, user } = await openFromImportsHeader();
    await fillIn({ user, dialog });
    await user.click(submitButton(dialog));

    expect(
      await within(dialog).findByText(/The upload may or may not have gone through/),
    ).toBeVisible();
    expect(within(dialog).getByRole("link", { name: "Imports" })).toHaveAttribute(
      "href",
      "/imports",
    );
    expect(submitButton(dialog)).toBeEnabled();
  });
});
