import { expect, pageContent, test } from "./fixtures.ts";

import type { Page } from "@playwright/test";

// Uploading a scan: dialog → import page → the mock worker's outcome after about 3 s.

async function importScan(page: Page, scanner: string, name: string) {
  await page.getByRole("button", { name: "Import scan" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Import scan" });
  await dialog.getByRole("combobox", { name: "Scanner" }).click();
  await page.getByRole("option", { name: scanner }).click();
  await dialog.getByLabel("File").setInputFiles({
    name,
    mimeType: "application/json",
    buffer: Buffer.from('{"Results":[]}'),
  });
  await expect(dialog.getByText(name)).toBeVisible();
  await dialog.getByRole("button", { name: "Import scan" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/imports\/[\w-]+$/);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("uploads a scan and watches its import complete", async ({ page }) => {
  await page.goto("/imports");

  await importScan(page, "Trivy", "trivy-e2e.json");

  const content = pageContent(page);
  await expect(content.getByText("Processing…")).toBeVisible();
  await expect(content.getByRole("definition").filter({ hasText: /^Completed$/ })).toBeVisible({
    timeout: 10_000,
  });
  await expect(content.getByText("Processing…")).toBeHidden();
});

test("shows a scan the worker can't read as failed", async ({ page }) => {
  await page.goto("/findings");

  await importScan(page, "Semgrep", "invalid-semgrep.json");

  await expect(
    pageContent(page).getByText("The file couldn't be read as Semgrep output."),
  ).toBeVisible({ timeout: 10_000 });
});
