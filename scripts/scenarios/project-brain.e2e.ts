/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "Reuse a curated note and a prompt across chats in the same project",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const project = await t3.project("DemoSynth", { "README.md": "# Demo audio project" });
    const thread = await t3.thread({
      project,
      title: "Launch readiness",
      messages: ["Plan a release"],
      model: "multi-turn",
    });
    const prompt = "Review playback timing and check the export queue.";
    const body = "Render stems at 48 kHz. Keep the first release offline.";
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const box = (name: string) => screen.getByRole("textbox", name);
    await screen
      .getByText("first fixture turn complete", { exact: true })
      .waitFor({ timeout: 30_000 });
    await button("Second Brain").waitFor();
    const composer = screen.getByTestId("composer-editor");
    await composer.fill(prompt);
    await composer.press("Enter");
    await browser.locator("[data-user-message-body]").filter({ hasText: prompt }).waitFor();
    await browser.evaluate(() => {
      const body = Array.from(document.querySelectorAll("[data-user-message-body]")).at(-1)!;
      const range = document.createRange();
      range.selectNodeContents(body);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    });
    await button("Add to context").waitFor();
    await app.screenshot("brain-highlight");
    await button("Add to context").click();
    await screen.getByTestId("brain-composer-bar").waitFor();
    await button("Second Brain").click();
    await button("New note").waitFor();
    await app.screenshot("brain-start");
    await button("New note").click();
    await box("Note path").fill("Decisions/Playback");
    await box("Markdown").fill(body);
    await screen.getByRole("checkbox", "Pin for new chats").click();
    await app.screenshot("brain-editor");
    await button("Preview").click();
    await screen.getByTestId("brain-markdown").waitFor();
    await button("Markdown").click();
    await button("Save note").click();
    await screen.getByText("Playback.md", { exact: true }).waitFor();
    await app.screenshot("brain-library");
    await button("Add to context").click();
    await button("Save collection").click();
    await box("Collection name").fill("DemoSynth launch");
    await button("Save").click();
    await screen.getByText("DemoSynth launch", { exact: true }).waitFor();
    await app.screenshot("brain-tray");
    await button("Clear tray").click();
    await button("Continue").click();
    await button("Browse notes").waitFor();
    await button("Storage").click();
    await button("Google Drive").click();
    await box("Folder path").waitFor();
    await app.screenshot("brain-storage");
    await button("Close").click();
    await button("Discard").click();
    const other = await t3.thread({
      project,
      title: "Export checklist",
      messages: ["Review the queue"],
      model: "multi-turn",
    });
    await t3.open(other);
    await button("Second Brain").click();
    await button("Context tray").click();
    await screen.getByText("DemoSynth launch", { exact: true }).click();
    await button("Insert into chat").click();
    const inserted = await browser.evaluate(
      () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
    );
    expect(inserted).toContain(prompt);
    expect(inserted).toContain(body);
    await app.screenshot("brain-inserted");
    await screen.getByRole("button", "New thread in DemoSynth", { exact: true }).first().click();
    await button("Skip pins for this chat").waitFor();
    await app.screenshot("brain-pinned");
    await screen.getByRole("button", "Pinned for first message").click();
    await screen.getByText("Playback.md", { exact: true }).waitFor();
    await app.screenshot("brain-preview");
    await button("Close").click();
    await button("Skip pins for this chat").click();
    await button("Second Brain").click();
    await button("Librarian").click();
    await button("Start review").waitFor();
    await app.screenshot("brain-review");
    await button("Close").click();
    await composer.fill("Check release readiness without memory.");
    await composer.press("Enter");
    await browser.locator("[data-user-message-body]").waitFor();
    const skipped = await browser.evaluate(
      () => document.querySelector("[data-user-message-body]")?.textContent ?? "",
    );
    expect(skipped).toContain("without memory");
    expect(skipped).not.toContain("48 kHz");
    await screen.getByRole("button", "New thread in DemoSynth", { exact: true }).first().click();
    await button("Skip pins for this chat").waitFor();
    await composer.fill("Check the audio settings.");
    await composer.press("Enter");
    await browser.locator("[data-user-message-body]").waitFor();
    const included = await browser.evaluate(
      () => document.querySelector("[data-user-message-body]")?.textContent ?? "",
    );
    expect(included).toContain(body);
    expect(included).not.toContain(prompt);
    expect(included.split("48 kHz")).toHaveLength(2);
    await app.screenshot("brain-first-turn");
    await button("Second Brain").click();
    await button("Context tray").click();
    await button("Source chat").click();
    await browser.locator("[data-user-message-body]").filter({ hasText: prompt }).waitFor();
    const source = await browser.evaluate(() =>
      Array.from(document.querySelectorAll("[data-user-message-body]"))
        .map((el) => el.textContent)
        .join("\n"),
    );
    expect(source).toContain(prompt);
    await app.screenshot("brain-source");
  },
);
