/// <reference lib="dom" />
import { expect } from "e2e";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { APP_DIR } from "../e2e.config.ts";
import { runPromise, test, WEB } from "./t3.ts";

test(
  "Build a private board, share a free skill and keep a copy after unlisting",
  WEB,
  async ({ t3, app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 930 });
    const project = await t3.project("DemoSynth", { "README.md": "# Demo music software" });
    for (const title of ["Audio device switching", "Export queue tests", "Review the piano roll"]) {
      await t3.thread({ project, title, messages: ["Prepare a plan"], model: "multi-turn" });
    }
    const thread = await t3.thread({
      project,
      title: "Launch readiness",
      messages: ["Check playback timing"],
      model: "multi-turn",
    });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const dashboardOption = async (name: string) => {
      await button("Dashboard options").click();
      await screen.getByRole("menuitem", name, { exact: true }).click();
    };
    const box = (name: string) => screen.getByRole("textbox", name, { exact: true });
    const tile = (id: string) => browser.locator('[data-card-id="' + id + '"]');
    const projectTool = (name: string) => tile("tools").getByRole("button", name, { exact: false });
    const main = browser.locator('[role="main"]');
    const nav = (name: string) => main.getByRole("button", name, { exact: true });
    const dialog = screen.getByRole("dialog");
    const action = (name: string) => dialog.getByRole("button", name, { exact: true });
    await button("Project tools").waitFor({ timeout: 120000 });
    await screen
      .getByText("first fixture turn complete", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    await button("New chat").first().click();
    await screen.getByTestId("dashboard-grid").waitFor();
    await box("Scratchpad").fill(
      "Compare the mix on headphones and speakers.\nCheck the offline export before release.",
    );
    await screen.getByRole("checkbox", "Verify the main user journey").click();
    await screen.getByRole("checkbox", "Run regression tests").click();
    await projectTool("Manage skills").waitFor();
    expect(
      await browser.evaluate(() => document.body.innerText.includes("Couldn’t save the dashboard")),
    ).toBe(false);
    await app.screenshot("dash-home");
    await projectTool("Second Brain").click();
    await action("New note").waitFor();
    await browser.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await dashboardOption("Customize");
    await tile("scratch").getByRole("button", "Move later").click();
    await tile("recent").getByRole("button", "Make compact").click();
    await app.screenshot("dash-customize");
    const handles = await browser.evaluate(() => {
      const point = (id: string) => {
        const rect = document
          .querySelector('[data-card-id="' + id + '"] [aria-label="Drag card"]')!
          .getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      };
      return { a: point("recent"), b: point("tools") };
    });
    await browser.mouse.move(handles.a.x, handles.a.y);
    await browser.mouse.down();
    await browser.mouse.move(handles.a.x + 16, handles.a.y);
    await browser.mouse.move(handles.b.x, handles.b.y);
    await browser.mouse.up();
    expect(
      await browser.evaluate(
        () => document.querySelector("[data-card-id]")?.getAttribute("data-card-id") ?? null,
      ),
    ).toBe("tools");
    await tile("recent").getByRole("button", "Move earlier").click();
    await button("Done").click();
    await browser.reload();
    await box("Scratchpad").waitFor();
    expect(
      await browser.evaluate(
        () =>
          document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Scratchpad"]')?.value ??
          "",
      ),
    ).toContain("headphones");
    expect(
      await browser.evaluate(() =>
        Array.from(document.querySelectorAll("[data-card-id]")).map((el) =>
          el.getAttribute("data-card-id"),
        ),
      ),
    ).toEqual(["recent", "tools", "starter:launch", "scratch", "starter:review"]);
    await dashboardOption("Manage dashboards");
    await app.screenshot("dash-manage");
    await action("Copy layout").click();
    await action("Music").click();
    await box("Dashboard name").fill("Studio");
    await action("Create dashboard").click();
    await screen.getByRole("heading", "Studio", { exact: true }).waitFor();
    expect(
      await browser.evaluate(
        () =>
          document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Scratchpad"]')?.value ??
          "missing",
      ),
    ).toBe("");
    await nav("Add-ons").click();
    await button("Paper digest").waitFor();
    await app.screenshot("dash-gallery");
    await button("Paper digest").click();
    await action("Save to Skills").waitFor();
    await app.screenshot("dash-preview");
    await action("Add to dashboard").click();
    await button("New add-on").click();
    await box("Name").fill("Mix review");
    await box("Description").fill("Audit transitions between songs.");
    await box("Instructions").fill(
      "List the three most audible transitions and explain how you would improve them.",
    );
    await app.screenshot("dash-editor");
    await action("Save and add").click();
    await button("Mix review").click();
    await action("Share").click();
    await action("Publish to this server").waitFor();
    await app.screenshot("dash-share");
    await action("Publish to this server").click();

    await screen.getByRole("heading", "Shared on this server", { exact: true }).waitFor();
    await button("Mix review").first().click();
    await action("Remove from library").click();
    await action("Remove from library").click();
    await button("Shared").click();
    await app.screenshot("dash-shared");
    await button("Mix review").click();
    await action("Add to dashboard").click();
    await button("Mix review").click();
    await action("Unlist add-on").click();
    await action("Unlist add-on").click();
    await screen.getByText("No one has shared an add-on here yet.", { exact: false }).waitFor();
    await nav("Dashboard").click();
    await screen.getByRole("heading", "Mix review").waitFor();
    await browser.setViewport({ width: 390, height: 845 });
    await screen.getByText("Add-on unlisted", { exact: true }).waitFor({ state: "hidden" });
    await app.screenshot("dash-narrow");
    expect(
      await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await browser.setViewport({ width: 1440, height: 930 });
    await tile("starter:paper").getByRole("button", "Card details").click();
    await action("Save to Skills").click();
    await action("Save skill").waitFor();
    await app.screenshot("dash-skill");
    await action("Save skill").click();
    await action("Add to dashboard").click();
    await action("On dashboard").waitFor();
    await action("Done").click();
    await screen.getByRole("region", "Mix review").getByRole("button", "Use in chat").click();
    await screen.getByTestId("composer-editor").waitFor();
    expect(
      await browser.evaluate(
        () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
      ),
    ).toContain("three most audible transitions");
    expect(
      await browser.evaluate(() => document.querySelectorAll("[data-user-message-body]").length),
    ).toBe(0);
    await app.screenshot("dash-draft");
    await browser.keyboard.press("Control+Alt+d");
    await dashboardOption("Manage dashboards");
    await action("New dashboard").click();
    await box("Dashboard name").fill("Research desk");
    await action("Research").click();
    await app.screenshot("dash-templates");
    await action("Create dashboard").click();
    await screen.getByRole("heading", "Research desk", { exact: true }).waitFor();
    await tile("starter:experiment").waitFor();
    await dashboardOption("Manage dashboards");
    await expect(dialog.getByRole("switch", "Open the dashboard on the home page")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await action("Save").click();
    await app.open("/");
    await screen.getByRole("heading", "Research desk", { exact: true }).waitFor();
    await projectTool("Manage skills").waitFor({ timeout: 15000 });
    await projectTool("Second Brain").waitFor();
    await app.screenshot("dash-research");
    await dashboardOption("Manage dashboards");
    await action("Export layout").click();
    await dialog.getByRole("checkbox", "Scratchpad").click();
    await app.screenshot("dash-export");
    await action("Cancel").click();
    await browser.keyboard.press("Control+Alt+Shift+a");
    await browser.keyboard.press("Control+Alt+Shift+a");
    await browser.locator('[data-slot="toast-title"]').first().waitFor({ state: "hidden" });
    await browser.setViewport({ width: 1150, height: 850 });
    await app.screenshot("dash-tablet");
    await nav("Add-ons").click();
    await button("New add-on").waitFor();
    const example = await runPromise(
      Effect.flatMap(FileSystem.FileSystem, (fs) =>
        fs.readFileString(APP_DIR + "/docs/user/examples/ai-engineering.t3dashboard.json"),
      ),
    );
    await browser.evaluate((text) => {
      const picker = document.querySelector<HTMLInputElement>('[role="main"] input[type="file"]')!;
      const pack = new DataTransfer();
      pack.items.add(
        new File([text], "ai-engineering.t3dashboard.json", { type: "application/json" }),
      );
      picker.files = pack.files;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      return null;
    }, example);
    await action("Current dashboard").click();
    await action("Select none").click();
    await dialog.getByRole("checkbox", "Workflow review").click();
    await app.screenshot("dash-import");
    await action("Add cards").click();
    await screen.getByRole("heading", "Workflow review").waitFor();
    await screen.getByRole("heading", "Research desk", { exact: true }).waitFor();
    expect(await browser.evaluate(() => document.querySelectorAll("[data-card-id]").length)).toBe(
      8,
    );
    expect(
      await browser.evaluate(() => {
        const last = document.querySelectorAll("[data-card-id]")[7]?.getBoundingClientRect();
        return !!last && last.top >= 0 && last.bottom <= innerHeight + 1;
      }),
    ).toBe(true);
    await app.screenshot("dash-imported");
    await browser.setViewport({ width: 390, height: 845 });
    await nav("Add-ons").click();
    await button("Paper digest").click();
    await action("Customize a copy").waitFor();
    expect(
      await browser.evaluate(() =>
        Array.from(document.querySelectorAll('[role="dialog"] button')).every((button) => {
          const bounds = button.getBoundingClientRect();
          return bounds.width === 0 || bounds.right <= window.innerWidth + 1;
        }),
      ),
    ).toBe(true);
    await app.screenshot("dash-phone-preview");
  },
);
