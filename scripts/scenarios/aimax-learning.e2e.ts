/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "Learn from two permitted chats and honor a one-turn override and temporary chats",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const project = await t3.project("Research lab");
    const chat = async (title: string, folder = project) =>
      t3.thread({ project: folder, title, messages: ["Plan the experiment"], model: "multi-turn" });
    const first = await chat("Trial A");
    const second = await chat("Trial B");
    const fresh = await chat("Follow-up");
    const excluded = await chat("Confidential", await t3.project("Excluded project"));
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const toggle = (name: string) => screen.getByRole("switch", name);
    const composer = screen.getByTestId("composer-editor");
    const learn = async () => {
      await button("Open AIMAX").click();
      await screen.getByRole("dialog").getByRole("button", "Learning").click();
    };
    const close = () => button("Close").click();
    async function teach(value: string) {
      await composer.fill("Explain the evaluation method.");
      await composer.press("Enter");
      await screen.getByText("second fixture turn complete").waitFor();
      await composer.fill(value);
      await composer.press("Enter");
      await screen.getByText(value, { exact: true }).last().waitFor();
    }
    await t3.open(first);
    await learn();
    await toggle("Learn from feedback").check();
    await screen.getByRole("combobox", "Allowed chats").click();
    await screen.getByRole("option", "Relevant conversations").click();
    await app.screenshot("controls");
    await toggle("Use approved preferences").check();
    await close();
    await teach("Be brief.");
    await learn();
    await screen.getByText("Pending examples · 1").waitFor();
    await screen.getByText("Nothing to review yet").waitFor();
    await close();
    await t3.open(second);
    await teach("Please keep it concise.");
    await learn();
    await button("Save preference").waitFor();
    await screen.getByText("Evidence", { exact: true }).click();
    await app.screenshot("review");
    await button("Save preference").click();
    await button("Edit preference").waitFor();
    await close();
    await t3.open(fresh);
    const preference = "Keep explanations concise.";
    await composer.fill("Explain the method.");
    await button(preference).waitFor();
    await button("Enhance prompt").click();
    await screen.getByRole("dialog").getByText("Preference · 1").waitFor();
    await app.screenshot("preference-context");
    await button("Keep original").click();
    await learn();
    await toggle("Disable personalization").check();
    await close();
    await expect(button(preference)).not.toBeVisible();
    await learn();
    await toggle("Disable personalization").uncheck();
    await toggle("Pause learning").check();
    await app.screenshot("paused");
    await close();
    await button(preference).waitFor();
    await composer.fill("Give me a detailed explanation.");
    await expect(button(preference)).not.toBeVisible();
    await composer.press("Enter");
    await screen.getByText("second fixture turn complete").waitFor();
    const sent = () =>
      browser.evaluate(() =>
        Array.from(document.querySelectorAll("[data-user-message-body]"))
          .map((n) => n.textContent)
          .join("\n"),
      );
    expect(await sent()).not.toContain("[AIMAX preferences");
    await composer.fill("Explain the next step.");
    await button(preference).waitFor();
    await learn();
    await toggle("Temporary chat").check();
    await app.screenshot("temporary");
    await close();
    await expect(button(preference)).not.toBeVisible();
    await learn();
    await toggle("Temporary chat").uncheck();
    await close();
    await button(preference).waitFor();
    await composer.press("Enter");
    await screen.getByText("AIMAX preferences for this turn", { exact: false }).last().waitFor();
    expect(await sent()).toContain(preference);
    await t3.open(excluded);
    await composer.fill("Explain the method.");
    await expect(button(preference)).not.toBeVisible();
    await learn();
    await screen.getByText("No saved defaults.").waitFor();
    await close();
    await t3.open(first);
    await learn();
    await button("Edit preference").click();
    await screen.getByRole("textbox", "Only for these keywords").fill("code, tests");
    await button("Save preference").click();
    await button("Edit preference").waitFor();
    await close();
    await composer.fill("Explain the method.");
    await expect(button(preference)).not.toBeVisible();
    await composer.fill("Explain the code.");
    await button(preference).waitFor();
    await button("Remove Keep explanations concise. from this message").click();
    await expect(button(preference)).not.toBeVisible();
    await composer.fill("");
    await composer.fill("Explain the tests.");
    await button(preference).waitFor();
    await learn();
    await button("Forget").click();
    await screen.getByText("No saved defaults.").waitFor();
    await close();
    await composer.fill("Explain it again.");
    await expect(button(preference)).not.toBeVisible();
  },
);
