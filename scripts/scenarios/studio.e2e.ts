/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "Review a Studio assignment, inspect an isolated variant and withdraw a Pup brief",
  WEB,
  async ({ t3, app, browser, screen }) => {
    await browser.setViewport({ width: 1390, height: 900 });
    const project = await t3.project("Soundboard", { "README.md": "# Soundboard" });
    const thread = await t3.thread({
      project,
      title: "Playback checks",
      messages: ["Check playback and export."],
      model: "multi-turn",
    });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const studio = browser.locator("[data-studio]");
    const nav = (name: string) => studio.getByRole("button", name, { exact: true });
    const field = (name: string) => studio.getByRole("textbox", name);
    await screen
      .getByText("first fixture turn complete", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    await button("Dashboard").first().click();
    await button("Studio").click();
    await field("Objective").fill("Prepare Soundboard for launch. Check export and playback.");
    await app.screenshot("studio-plan");
    await nav("Create plan").click();
    await nav("Review launch").first().waitFor();
    await app.screenshot("studio-missions");
    await nav("Pup").click();
    await nav("Review private brief").click();
    await button("Save on host").click();
    await nav("Withdraw").waitFor();
    await app.screenshot("studio-brief");
    await nav("Withdraw").click();
    await screen.getByText("No briefs saved.", { exact: true }).waitFor();
    await nav("Workflows").click();
    await nav("Use existing prompts").click();
    await nav("Use selected prompts").click();
    await field("Workflow goal").fill("Check readiness");
    await nav("Save workflow").click();
    await app.screenshot("studio-workflow");
    await nav("Second Brain").click();
    await button("Sync").click();
    await button("Open storage settings").click();
    await button("Local folder").click();
    await screen.getByRole("textbox", "Folder path").fill(project);
    await button("Connect folder").click();
    await screen.getByText("Folder connected", { exact: true }).waitFor();
    await button("Sync").click();
    await button("Create snapshot").click();
    await screen.getByRole("textbox", "Snapshot name").fill("Laptop setup");
    await screen.getByRole("checkbox", "Check readiness", { exact: true }).click();
    await button("Save to folder").click();
    await button("Check for snapshots").click();
    await button("Review import").click();
    await screen.getByRole("checkbox", "Check readiness", { exact: true }).click();
    await app.screenshot("studio-sync");
    await button("Import selected").click();
    await screen.getByText("Workflows 0", { exact: false }).first().waitFor();
    await button("Remove snapshot Laptop setup").click();
    await button("Remove snapshot").click();
    await screen.getByText("No snapshots in this folder yet.", { exact: false }).first().waitFor();
    await button("Close").first().click();
    await nav("Parallel").click();
    await field("Objective").fill("Explore two layouts for the mixer.");
    await field("Base branch").fill("main");
    await nav("Create plan").click();
    const model = studio.getByRole("combobox", "Assignment model").first();
    await model.click();
    await screen.getByRole("option", "Multi turn", { exact: false }).first().click();
    await nav("Review launch").first().click();
    const dialog = screen.getByRole("dialog");
    expect(await dialog.textContent()).toContain("New worktree");
    expect(await dialog.textContent()).toContain("Multi turn");
    await app.screenshot("studio-before-launch");
    await button("Launch agent").click();
    await nav("Load answer").first().waitFor({ timeout: 45000 });
    await nav("Load answer").first().click();
    await nav("Approve handoff").click();
    await studio.getByRole("combobox", "Assignment model").first().click();
    await screen.getByRole("option", "Multi turn", { exact: false }).first().click();
    await nav("Review launch").first().click();
    expect(await dialog.textContent()).toContain("Multi turn");
    await button("Launch agent").click();
    await nav("Load answer").first().waitFor({ timeout: 45000 });
    await nav("Load answer").first().click();
    await nav("Approve handoff").click();
    await nav("Choose this version").nth(1).waitFor();
    await app.screenshot("studio-variants");
    await nav("Choose this version").first().click();
    await nav("Prepare integration").click();
    await nav("Cancel integration").waitFor();
    await app.screenshot("studio-comparison");
    await nav("Cancel integration").click();
    await nav("Research").click();
    for (const [name, f1] of [
      ["Baseline", "0.81"],
      ["With context", "0.84"],
    ] as const) {
      await nav("New experiment").click();
      await screen.getByRole("textbox", "Experiment name").fill(name);
      await screen.getByRole("textbox", "Dataset, version and split").fill("Demo corpus v1 · dev");
      await screen.getByRole("textbox", "Random seed").fill("42");
      await screen.getByRole("textbox", "Metrics").fill("macro_f1 = " + f1);
      await button("Save experiment").click();
      await studio.getByRole("checkbox", "Compare " + name, { exact: true }).click();
    }
    await studio.getByRole("checkbox", "Show differences", { exact: false }).click();
    await nav("LaTeX table").waitFor();
    await app.screenshot("studio-research");
    await nav("Playground").click();
    await field("Shared task").fill("How would you evaluate an imbalanced text classifier?");
    for (const [index, name] of ["A", "B"].entries()) {
      await studio.getByRole("combobox", "Model " + name, { exact: true }).click();
      await screen.getByRole("option", "Multi turn", { exact: false }).first().click();
      await field("Extra instructions")
        .nth(index)
        .fill(index === 0 ? "Give an example." : "Use a checklist.");
    }
    await nav("Save trial").click();
    await nav("Run A").waitFor();
    await app.screenshot("studio-playground");
    await nav("Run A").click();
    await nav("Run B").click();
    await studio.getByText("Complete", { exact: true }).nth(1).waitFor({ timeout: 45000 });
    await nav("Start blind review").click();
    for (const name of ["A", "B"]) {
      const rating = studio.getByRole("group", "Rate answer " + name);
      await rating.getByRole("button", "3", { exact: true }).click();
    }
    await nav("Lock scores and reveal").click();
    await nav("Export results").waitFor();
    await nav("Improve T3").click();
    await field("Objective").fill("Make project icons configurable");
    await field("Base branch").fill("main");
    await studio.getByRole("checkbox", "This folder contains my T3 fork", { exact: false }).click();
    await nav("Create plan").click();
    await nav("Review launch").first().click();
    expect(
      await browser.evaluate(
        () => document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')?.value ?? "",
      ),
    ).toContain("apps/web/src/components/sidebar");
    await app.screenshot("studio-improve");
    await button("Cancel").click();
    await browser.setViewport({ width: 390, height: 844 });
    await nav("Missions").click();
    await nav("Review launch").first().waitFor();
    await app.screenshot("studio-phone");
    expect(
      await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await browser.setViewport({ width: 1390, height: 900 });
    await t3.open(thread);
    await screen.getByText("first fixture turn complete", { exact: true }).first().waitFor();
    const composer = screen.getByTestId("composer-editor");
    await composer.fill("Check the export queue before release.");
    await composer.press("Enter");
    await browser.locator("[data-user-message-body]").first().waitFor();
    await browser.evaluate(() => {
      const body = document.querySelector("[data-user-message-body]")!;
      const range = document.createRange();
      range.selectNodeContents(body);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      return true;
    });
    await button("Make interactive").click();
    await field("App name").fill("Release tracker");
    await app.screenshot("studio-selected-output");
    await nav("Create app").click();
    await studio.getByText("Release tracker", { exact: true }).first().waitFor();
    await app.screenshot("studio-mini-app");
  },
);
