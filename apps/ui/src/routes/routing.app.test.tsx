import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  CUSTOM_AUDITOR_ROLE,
  SEED_ASSETS,
  SEED_CUSTOM_FIELDS,
  SEED_FINDINGS,
  SEED_INGESTIONS,
  SEED_USERS,
  SEED_VULNERABILITIES,
} from "@/mocks/fixtures/index.ts";
import { expectConsoleLog } from "@/test/console.ts";
import { renderApp } from "@/test/render-app.tsx";

// Route wiring and the authenticated shell, against the MSW mock API. Feature behavior lives in
// the per-feature *.app.test.tsx files.

function activeNavItem() {
  return document.querySelector<HTMLElement>("a[data-active]");
}

describe("list routes", () => {
  it.each([
    ["/assets", "Assets", SEED_ASSETS[0].id, "Asset details"],
    ["/findings", "Findings", SEED_FINDINGS[0].id, "Finding details"],
    ["/findings/triage", "Triage", SEED_FINDINGS[0].id, "Finding details"],
    ["/settings/users", "Users", SEED_USERS[1].id, "User details"],
    ["/vulnerabilities", "Vulnerabilities", SEED_VULNERABILITIES[0].id, "Vulnerability details"],
    ["/settings/custom-fields", "Custom fields", SEED_CUSTOM_FIELDS[0].id, "Custom field details"],
    ["/settings/roles", "Roles", CUSTOM_AUDITOR_ROLE.id, "Role details"],
    ["/imports", "Imports", SEED_INGESTIONS[0].id, "Import details"],
  ])("%s renders its page and opens ?selected= as a preview", async (path, title, id, preview) => {
    renderApp({ path: `${path}?selected=${id}` });

    expect(
      await screen.findByRole("heading", { level: 1, name: title, hidden: true }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: preview })).toBeVisible();
  });

  it("drops a selected value that is not a string", async () => {
    const { router } = renderApp({ path: "/assets" });
    await screen.findByRole("heading", { level: 1, name: "Assets" });

    await router.navigate({ to: "/assets", search: { filter: "web", selected: 42 } as never });

    await waitFor(() => expect(router.state.location.search).not.toHaveProperty("selected"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["/", "Dashboard"],
    ["/findings/import", "Import findings"],
  ])("%s renders its page", async (path, title) => {
    renderApp({ path });

    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

describe("authenticated shell", () => {
  it("shows the navigation with a triage count", async () => {
    renderApp({ path: "/assets" });
    const triage = await screen.findByRole("link", { name: /Triage/ });

    expect(screen.getByText("Exposure")).toBeVisible();
    for (const label of ["Dashboard", "Findings", "Assets", "Vulnerabilities", "Imports"]) {
      expect(screen.getByRole("link", { name: label })).toBeVisible();
    }
    // Seed: two active findings to triage.
    await waitFor(() => expect(triage).toHaveTextContent("2"));
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings/users",
    );
    expect(screen.getByRole("button", { name: "New finding" })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Import findings/ })).not.toBeInTheDocument();
  });

  it("hides zero counts", async () => {
    renderApp({ path: "/assets", scenario: "empty" });

    const triage = await screen.findByRole("link", { name: /Triage/ });
    await screen.findByRole("heading", { level: 1, name: "Assets" });
    expect(within(triage).queryByText("0")).not.toBeInTheDocument();
  });

  it.each([
    ["/", "Dashboard"],
    [`/assets/${SEED_ASSETS[0].id}`, "Assets"],
    ["/findings/triage", "Triage"],
    ["/findings", "Findings"],
    [`/findings/${SEED_FINDINGS[0].id}`, "Findings"],
    ["/findings/import", "Findings"],
    [`/vulnerabilities/${SEED_VULNERABILITIES[0].id}`, "Vulnerabilities"],
    ["/imports", "Imports"],
    [`/imports/${SEED_INGESTIONS[0].id}`, "Imports"],
    [`/settings/users/${SEED_USERS[0].id}/edit`, "Users"],
    [`/settings/roles/${CUSTOM_AUDITOR_ROLE.id}`, "Roles"],
    [`/settings/custom-fields/${SEED_CUSTOM_FIELDS[0].id}/edit`, "Custom fields"],
  ])("marks the navigation item for %s as active", async (path, label) => {
    renderApp({ path });

    await waitFor(() => expect(activeNavItem()).toHaveTextContent(label));
  });

  it("shows the list count in the page header", async () => {
    renderApp({ path: "/vulnerabilities" });

    const heading = await screen.findByRole("heading", { level: 1, name: "Vulnerabilities" });
    expect(heading.parentElement).toHaveTextContent(String(SEED_VULNERABILITIES.length));
  });

  it("offers no import entry point while the import page is disabled", async () => {
    renderApp({ path: "/findings" });

    expect(await screen.findByRole("heading", { level: 1, name: "Findings" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });

  it("links detail pages back to their list through breadcrumbs", async () => {
    const [ROBIN] = SEED_USERS;
    const { router, user } = renderApp({ path: `/settings/users/${ROBIN.id}/edit` });
    const breadcrumb = () => screen.findByRole("navigation", { name: "Breadcrumb" });

    expect(await screen.findByRole("heading", { level: 1, name: "Edit user" })).toBeVisible();
    expect(within(await breadcrumb()).getByText("Edit")).toBeVisible();
    await user.click(within(await breadcrumb()).getByRole("link", { name: ROBIN.displayName }));
    expect(await screen.findByRole("heading", { level: 1, name: ROBIN.displayName })).toBeVisible();
    expect(router.state.location.pathname).toBe(`/settings/users/${ROBIN.id}`);

    await user.click(within(await breadcrumb()).getByRole("link", { name: "Users" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Users" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/users");
  });
});

describe("settings area", () => {
  const leaveSettings = () => screen.findByRole("link", { name: "Leave settings" });

  it("swaps the sidebar for the settings sections", async () => {
    const { router, user } = renderApp({ path: "/findings" });

    await user.click(await screen.findByRole("link", { name: "Settings" }));

    expect(await leaveSettings()).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/users");
    for (const label of ["Access", "Assets"]) {
      expect(screen.getByText(label)).toBeVisible();
    }
    expect(screen.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/settings/users");
    expect(screen.getByRole("link", { name: "Roles" })).toHaveAttribute("href", "/settings/roles");
    expect(screen.getByRole("link", { name: "Custom fields" })).toHaveAttribute(
      "href",
      "/settings/custom-fields",
    );
    for (const label of ["Dashboard", /Triage/, "Findings"]) {
      expect(screen.queryByRole("link", { name: label })).not.toBeInTheDocument();
    }
    const settingsNav = document.querySelector<HTMLElement>("[data-mode='settings']")!;
    expect(within(settingsNav).queryByRole("button", { name: "New finding" })).toBeNull();
  });

  it("titles settings pages once, in the page column", async () => {
    renderApp({ path: "/settings/roles" });

    expect(await screen.findByRole("heading", { level: 1, name: "Roles" })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("goes back to the page Settings was opened from, filters included", async () => {
    const { router, user } = renderApp({ path: "/assets?filter=web" });

    await user.click(await screen.findByRole("link", { name: "Settings" }));
    await user.click(await screen.findByRole("link", { name: "Roles" }));
    await screen.findByRole("heading", { level: 1, name: "Roles" });
    await user.click(await leaveSettings());

    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/assets");
    expect(router.state.location.search).toMatchObject({ filter: "web" });
    expect(screen.getByRole("link", { name: "Settings" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Leave settings" })).not.toBeInTheDocument();
  });

  it("goes back to the dashboard when Settings was opened directly", async () => {
    const { router, user } = renderApp({ path: "/settings/custom-fields" });

    await user.click(await leaveSettings());

    expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });

  it("opens /settings on its first section", async () => {
    const { router } = renderApp({ path: "/settings" });

    expect(await screen.findByRole("heading", { level: 1, name: "Users" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/users");
  });
});

describe("not found", () => {
  const MISSING_ID = "00000000-0000-4000-8000-000000000000";

  it("shows an unknown URL inside the shell, with a way back to the dashboard", async () => {
    const { router, user } = renderApp({ path: "/does-not-exist" });

    expect(await screen.findByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
    expect(screen.getByText("This page doesn't exist.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeVisible();

    await user.click(screen.getByRole("link", { name: "Go to dashboard" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });

  it.each([
    [`/assets/${MISSING_ID}`, "asset", "Assets", "/assets"],
    [`/findings/${MISSING_ID}`, "finding", "Findings", "/findings"],
    [`/vulnerabilities/${MISSING_ID}`, "vulnerability", "Vulnerabilities", "/vulnerabilities"],
    [`/vulnerabilities/${MISSING_ID}/edit`, "vulnerability", "Vulnerabilities", "/vulnerabilities"],
    [`/imports/${MISSING_ID}`, "import", "Imports", "/imports"],
    [`/settings/users/${MISSING_ID}`, "user", "Users", "/settings/users"],
    [`/settings/roles/${MISSING_ID}/edit`, "role", "Roles", "/settings/roles"],
    [
      `/settings/custom-fields/${MISSING_ID}`,
      "custom field",
      "Custom fields",
      "/settings/custom-fields",
    ],
  ])("shows %s as a missing %s under its list", async (path, noun, list, listPath) => {
    expectConsoleLog("does not exist");
    renderApp({ path });

    expect(await screen.findByText(`This ${noun} doesn't exist or was deleted.`)).toBeVisible();
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getByRole("link", { name: list })).toHaveAttribute("href", listPath);
    expect(within(breadcrumb).getByText("Not found")).toBeVisible();
    expect(screen.getByRole("link", { name: `Back to ${list.toLowerCase()}` })).toHaveAttribute(
      "href",
      listPath,
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("drops the previous page's title and breadcrumbs", async () => {
    expectConsoleLog("does not exist");
    const { router } = renderApp({ path: `/settings/roles/${CUSTOM_AUDITOR_ROLE.id}` });
    expect(
      await screen.findByRole("heading", { level: 1, name: CUSTOM_AUDITOR_ROLE.name }),
    ).toBeVisible();

    await router.navigate({ to: "/assets/$id", params: { id: MISSING_ID } });

    const breadcrumb = await screen.findByRole("navigation", { name: "Breadcrumb" });
    await waitFor(() =>
      expect(within(breadcrumb).getByRole("link", { name: "Assets" })).toBeVisible(),
    );
    expect(screen.queryByText(CUSTOM_AUDITOR_ROLE.name)).not.toBeInTheDocument();
    expect(within(breadcrumb).queryByRole("link", { name: "Roles" })).not.toBeInTheDocument();
  });
});
