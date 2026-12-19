/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";
test(
  "Repeated corrections update only an invoked Assisted skill after approval and allow restore",
  WEB,
  async ({ t3, app, screen, browser }) => {
    const project = await t3.project("Classification");
    const a = await t3.thread({ project, title: "Survey A", messages: ["Load my notes."] });
    const b = await t3.thread({ project, title: "Survey B", messages: ["Read my notes."] });
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const toggle = (name: string) => screen.getByRole("switch", name);
    const box = (name: string) => screen.getByRole("textbox", name);
    const composer = screen.getByTestId("composer-editor");
    const tab = (name: string) =>
      screen.getByRole("dialog").getByRole("button", name, { exact: true }).click();
    const open = async (name: string) => {
      await button("Open AIMAX").click();
      await tab(name);
    };
    const original = "Never guess the target column.";
    const step = "Include macro F1 and a confusion matrix.";
    await t3.open(a);
    await open("Skills");
    await button("New skill").click();
    await box("Skill name").fill("Study protocol");
    await box("Instructions added to the agent’s input").fill(original);
    await toggle("Assisted learning").check();
    await screen.getByText("Protected paragraphs (0)").click();
    await screen.getByRole("checkbox", original).check();
    await button("Save skill").click();
    await button("Edit Study protocol").waitFor();
    await tab("Learning");
    await toggle("Learn from feedback").check();
    await screen.getByText("Invoked skills only").waitFor();
    await button("Close").click();
    async function teach(feedback: string) {
      await composer.fill("Run the analysis.");
      await open("Skills");
      await button("Use once").click();
      await button("Study protocol").waitFor();
      await composer.press("Enter");
      await screen.getByText("second fixture turn complete").waitFor();
      await composer.fill(feedback);
      await composer.press("Enter");
      await screen.getByText(feedback, { exact: true }).last().waitFor();
    }
    await teach("Please include macro F1 and a confusion matrix.");
    await open("Learning");
    await screen.getByText("Pending examples · 1").waitFor();
    await button("Close").click();
    await t3.open(b);
    await teach("Always include macro F1 and a confusion matrix.");
    await open("Learning");
    await button("Add to skill").waitFor();
    await app.screenshot("procedure");
    await tab("Skills");
    await screen.getByRole("dialog").getByText(original, { exact: true }).waitFor();
    await tab("Learning");
    await button("Add to skill").click();
    await screen.getByText("Nothing to review yet").waitFor();
    await tab("Skills");
    await button("Edit Study protocol").click();
    await box("Instructions added to the agent’s input").waitFor();
    const contents = () =>
      browser.evaluate(() => Array.from(document.querySelectorAll("textarea")).map((t) => t.value));
    expect(await contents()).toContain(original + "\n\n" + step);
    await button("Version history").click();
    await button("Compare").click();
    await button("Restore version").waitFor();
    await app.screenshot("undo-procedure");
    await button("Restore version").click();
    await screen.getByRole("dialog").getByText(original, { exact: true }).waitFor();
    await button("Edit Study protocol").click();
    await screen.getByText("Learning settings", { exact: true }).click();
    await toggle("Include when this project learns across chats").uncheck();
    await button("Save skill").click();
    await button("Close").click();
    await t3.open(
      await t3.thread({ project, title: "Excluded skill", messages: ["Review the trial."] }),
    );
    await teach("Please include macro F1 and a confusion matrix.");
    await open("Learning");
    await screen.getByText("Pending examples · 0").waitFor();
  },
);
