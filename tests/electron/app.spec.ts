// @ts-nocheck
import { test, expect, hasTmux } from "./fixtures/electron.js";

async function waitForProjectForm(page: any): Promise<void> {
  await expect(page.getByTestId("project-form")).toBeVisible();
  await page.waitForTimeout(250);
}

test.describe("Electron desktop app flows", () => {
  test.beforeEach(function () {
    if (!hasTmux()) {
      console.warn("Skipping Electron desktop E2E: tmux binary not found.");
      this.skip();
    }
  });

  test("opens settings and persists typography changes", async ({ page }) => {
    await page.getByTestId("open-settings-button").click();
    await expect(page.getByTestId("settings-panel")).toBeVisible();
    await expect(page.getByTestId("settings-bind-input").locator("input")).toHaveValue(
      "127.0.0.1:0",
    );

    await page.getByTestId("settings-tab-typography").click();
    const scaleValue = page.getByTestId("settings-scale-value");
    await expect(scaleValue).toHaveText("0");
    await page.getByTestId("settings-scale-increase").click();
    await expect(scaleValue).toHaveText("+1");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByTestId("settings-panel")).not.toBeVisible();

    await page.getByTestId("open-settings-button").click();
    await page.getByTestId("settings-tab-typography").click();
    await expect(page.getByTestId("settings-scale-value")).toHaveText("+1");
  });

  test("creates, edits, and deletes a project", async ({ page }) => {
    const projectName = `desktop-project-${Date.now()}`;

    await page.getByTestId("open-projects-button").click();
    await expect(page.getByTestId("projects-view")).toBeVisible();
    await page.getByTestId("projects-add-button").click();
    await waitForProjectForm(page);
    await page.getByTestId("project-name-input").locator("input").fill(projectName);
    await page.getByTestId("project-path-input").locator("input").fill("/tmp");
    await page
      .getByTestId("project-description-input")
      .locator("input")
      .fill("Created by desktop E2E");
    await page.getByTestId("project-submit-button").click();
    await expect(page.getByTestId("project-form")).not.toBeVisible();

    await expect(page.getByTestId("project-dashboard-title")).toContainText(projectName);
    const projectItem = page.locator('[data-testid^="project-item-"]').filter({
      hasText: projectName,
    });
    await expect(projectItem).toBeVisible();

    await projectItem.hover();
    await projectItem.locator('[data-testid^="project-edit-"]').click();
    await waitForProjectForm(page);
    await page
      .getByTestId("project-description-input")
      .locator("input")
      .fill("Updated by desktop E2E");
    await page.getByTestId("project-submit-button").click();
    await expect(page.getByTestId("project-form")).not.toBeVisible();
    await expect(page.getByText("Updated by desktop E2E", { exact: true })).toBeVisible();

    await projectItem.hover();
    await projectItem.locator('[data-testid^="project-delete-"]').click();
    await expect(page.getByTestId("delete-project-dialog")).toBeVisible();
    await page.getByTestId("confirm-delete-button").click();
    await expect(projectItem).toHaveCount(0);
  });

  test("opens analysis and AI log views", async ({ page }) => {
    await page.getByTestId("open-stats-button").click();
    await expect(page.getByTestId("stats-view")).toBeVisible();

    await page.getByTestId("open-ai-logs-button").click();
    await expect(page.getByTestId("ai-logs-view")).toBeVisible();
  });
});
