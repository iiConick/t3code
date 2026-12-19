/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "Save a selected prompt as a project skill and reuse it without sending a turn",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const prompt = "Review the paper for unsupported claims and cite a section for each finding.";
    const project = await t3.project("Research", {
      "README.md": "# Research\nReview evidence by section.",
    });
    const thread = await t3.thread({
      project,
      title: "Evidence review",
      messages: ["Plan a reading list"],
      model: "multi-turn",
    });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name);
    const box = (name: string) => screen.getByRole("textbox", name);
    await screen
      .getByText("first fixture turn complete", { exact: true })
      .waitFor({ timeout: 30_000 });
    await button("Manage skills").waitFor();
    const composer = screen.getByTestId("composer-editor");
    await composer.fill(prompt);
    await composer.press("Enter");
    await browser.locator("[data-user-message-body]").waitFor();
    await browser.evaluate(() => {
      const body = document.querySelector("[data-user-message-body]")!;
      const range = document.createRange();
      range.selectNodeContents(body);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    });
    await button("Create skill").waitFor();
    await app.screenshot("highlight-prompt");
    await button("Skill Studio").click();
    await box("Skill name").fill("Review Paper");
    await app.screenshot("create-from-selection");
    await button("Use as written").click();
    await box("When to use it").fill("Check a research paper for unsupported claims.");
    await app.screenshot("review-prompt");
    await button("Save skill").click();
    await button("Copy mention").waitFor();
    await app.screenshot("saved");
    await button("My skills").click();
    await screen.getByText("$review-paper", { exact: true }).waitFor();
    await app.screenshot("reopened-library");
    await screen.getByText("$review-paper", { exact: true }).click();
    await box("Instructions").waitFor();
    const text = await browser.evaluate(() =>
      Array.from(document.querySelectorAll("textarea")).map((t) => t.value),
    );
    expect(text).toContain(prompt);
    await box("Instructions").fill(prompt + " Include a concrete fix.");
    await button("Save changes").click();
    await button("Use in chat").click();
    await screen.getByTestId("composer-editor").waitFor();
    const draft = await browser.evaluate(
      () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
    );
    expect(draft).toContain("$review-paper");
    await app.screenshot("reused");
    await button("Create skill from prompt").click();
    await box("Skill name").fill("review-paper");
    await button("Use as written").click();
    await box("When to use it").fill("Duplicate attempt");
    await button("Save skill").click();
    await screen
      .getByText(
        "A skill with that name already exists. Open it to edit or choose a different name.",
      )
      .waitFor();
    await box("Skill name").fill("new-copy");
    await button("Close").click();
    await button("Discard").click();
    const bounds = await browser.evaluate(() => {
      const nodes = document.querySelectorAll("[data-assistant-citation-source]");
      const body = nodes[nodes.length - 1]!;
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let text = walker.nextNode();
      while (text && !text.textContent?.includes("fixture")) text = walker.nextNode();
      const range = document.createRange();
      range.selectNodeContents(text!);
      const rect = range.getBoundingClientRect();
      return { left: rect.left + 1, right: rect.right - 1, y: rect.top + rect.height / 2 };
    });
    await browser.mouse.move(bounds.left, bounds.y);
    await browser.mouse.down();
    await browser.mouse.move((bounds.left + bounds.right) / 2, bounds.y);
    await browser.mouse.move(bounds.right, bounds.y);
    await browser.mouse.up();
    await button("Create skill").waitFor();
    await app.screenshot("highlight-reply");
    await button("Skill Studio").click();
    await screen.getByText("Selected reply", { exact: true }).waitFor();
    await button("Close").click();
    await browser.locator('[aria-label="Create skill from reply"]').last().click();
    await screen.getByText("Selected reply", { exact: true }).waitFor();
    await button("Close").click();
    const preserved = await browser.evaluate(
      () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
    );
    expect(preserved).toContain("$review-paper");
    await button("Manage skills").click();
    await screen.getByRole("dialog").getByText("$review-paper", { exact: true }).click();
    await button("Insert instructions").click();
    const expanded = await browser.evaluate(
      () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
    );
    expect(expanded).toContain("$review-paper");
    expect(expanded).toContain(prompt + " Include a concrete fix.");
    await app.screenshot("inserted-instructions");
    await button("Manage skills").click();
    await screen.getByRole("dialog").getByText("$review-paper", { exact: true }).click();
    await button("Version history").click();
    await button("Compare").click();
    await button("Restore version").waitFor();
    await app.screenshot("compare-skill");
    await button("Restore version").click();
    await button("My skills").click();
    await screen.getByRole("dialog").getByText("$review-paper", { exact: true }).click();
    await box("Instructions").waitFor();
    expect(
      await browser.evaluate(() =>
        Array.from(document.querySelectorAll("textarea")).map((t) => t.value),
      ),
    ).toContain(prompt);
    await button("Close").click();
    await button("Enhance prompt").click();
    await box("Revision").waitFor();
    await app.screenshot("enhance-preview");
    const revision = expanded + " Check the appendix too.";
    await box("Revision").fill(revision);
    await button("Use revision").click();
    await button("Undo").waitFor();
    await app.screenshot("enhanced");
    await button("Undo").click();
    expect(
      await browser.evaluate(
        () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
      ),
    ).toBe(expanded);
  },
);

test(
  "Inspect an active local AIMAX skill, undo a change and prepare a skill file without sending",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const project = await t3.project("Workshop");
    const thread = await t3.thread({
      project,
      title: "Analysis",
      messages: ["Explain the method"],
      model: "multi-turn",
    });
    await t3.open("/settings/chat");
    await screen.getByRole("switch", "Passive assistance").check();
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const box = (name: string) => screen.getByRole("textbox", name);
    const prompt = "Run my usual analysis, accuracy only today.";
    const original = "Check missing values.";
    const open = async () => {
      await button("Open AIMAX").click();
      await screen.getByRole("dialog").getByRole("button", "Skills", { exact: true }).click();
    };
    await screen.getByTestId("composer-editor").fill(prompt);
    await open();
    await button("Save prompt as skill").click();
    await box("Skill name").fill("Lab method");
    await box("Suggest for these tasks or keywords").fill("classification, metrics");
    await box("Instructions added to the agent’s input").fill(original);
    await screen.getByRole("switch", "Assisted learning").check();
    await box("Learning focus").fill("Keep reporting requirements consistent");
    await app.screenshot("aimax-learning");
    await button("Save skill").click();
    await button("Edit Lab method").click();
    await box("Instructions added to the agent’s input").fill(original + "\n\nReport macro F1.");
    await button("Save skill").click();
    await button("Use once").click();
    await button("Context (1)").click();
    await screen.getByText("AIMAX · 1 · Lab method", { exact: true }).last().click();
    await app.screenshot("aimax-context");
    await button("Enhance prompt").click();
    await screen.getByRole("dialog").getByText("AIMAX · 1 · Lab method", { exact: true }).waitFor();
    await button("Keep original").click();
    await button("Remove AIMAX · 1 · Lab method").click();
    await expect(button("Context (1)")).not.toBeVisible();
    await open();
    await button("Edit Lab method").click();
    await button("Version history").click();
    await button("Compare").click();
    await app.screenshot("aimax-compare");
    await button("Restore version").click();
    await screen.getByText(original, { exact: true }).waitFor();
    await button("Copy to Skill Studio").click();
    await box("Instructions").waitFor();
    expect(
      await browser.evaluate(() =>
        Array.from(document.querySelectorAll("textarea")).map((item) => item.value),
      ),
    ).toContain(original);
    await app.screenshot("aimax-copy");
    await button("Close").click();
    await button("Discard").click();
    expect(
      await browser.evaluate(
        () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? null,
      ),
    ).toBe(prompt);
  },
);
