import { test, WEB } from "./t3.ts";
test(
  "Hold a recurring decision at the daily limit and pass only approved text to Second Brain",
  WEB,
  async ({ t3, screen, app }) => {
    const project = await t3.project("Survey program");
    const chat = async (title: string) =>
      t3.thread({ project, title, messages: ["Load the schedule."] });
    const a = await chat("First survey");
    const b = await chat("Second survey");
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const composer = screen.getByTestId("composer-editor");
    async function open() {
      await button("Open AIMAX").click();
      await screen.getByRole("dialog").getByRole("button", "Learning").click();
    }
    async function select(name: string, option: string) {
      await screen.getByRole("combobox", name).click();
      await screen.getByRole("option", option).click();
    }
    async function teach() {
      await composer.fill("Review the publication plan.");
      await composer.press("Enter");
      await screen.getByText("second fixture turn complete").waitFor();
      const correction = "We decided to publish results quarterly.";
      await composer.fill(correction);
      await composer.press("Enter");
      await screen.getByText(correction, { exact: true }).last().waitFor();
    }
    await t3.open(a);
    await open();
    await screen.getByRole("switch", "Learn from feedback").check();
    await select("Allowed chats", "Relevant conversations");
    await select("Review frequency", "On request");
    await select("Daily cap", "0");
    await button("Close").click();
    await teach();
    await open();
    await screen.getByText("Pending examples · 1").waitFor();
    await button("Close").click();
    await t3.open(b);
    await teach();
    await open();
    await button("Review feedback").waitFor();
    await screen.getByText("Daily limit reached. Chat is still available.").waitFor();
    await app.screenshot("budget");
    await select("Daily cap", "1");
    await button("Review feedback").click();
    await screen.getByRole("textbox", "Project decision").fill("Publish study results quarterly.");
    await app.screenshot("note-review");
    await button("Add to Second Brain tray").click();
    await button("Save as note").waitFor();
    await app.screenshot("second-brain");
  },
);
