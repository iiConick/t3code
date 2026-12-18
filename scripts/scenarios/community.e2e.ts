/// <reference lib="dom" />
import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "Review a community skill, keep a local copy and prepare a public draft",
  WEB,
  async ({ t3, app, browser, screen }) => {
    await browser.setViewport({ width: 1390, height: 875 });
    const project = await t3.project("Studio", { "README.md": "# Review project" });
    const thread = await t3.thread({
      project,
      title: "Production notes",
      messages: ["Prepare a plan"],
      model: "multi-turn",
    });
    await t3.open(thread);
    const button = (name: string) => screen.getByRole("button", name, { exact: true });
    const nav = (name: string) =>
      browser.locator('[role="main"]').getByRole("button", name, { exact: true });
    const dialog = screen.getByRole("dialog");
    const action = (name: string) => dialog.getByRole("button", name, { exact: true });
    await screen
      .getByText("first fixture turn complete", { exact: true })
      .first()
      .waitFor({ timeout: 30000 });
    const api = "https://api.github.com/repos/iiConick/t3-community-gallery";
    const fixtures = [
      {
        name: "Decision brief",
        kind: "skill",
        description:
          "Compare two options against the same constraints and explain what would change your recommendation.",
        content:
          "Name the tradeoffs, compare the options and propose a small, reversible test. Only use information I provide.",
      },
      {
        kind: "checklist",
        name: "Ready to share",
        description:
          "Check a reusable prompt for missing context and private details before sharing it.",
        content:
          "Remove private examples\nTry the prompt on a second task\nCheck requested permissions",
      },
    ].map((addon, index) => ({
      number: 2 - index,
      repository_url: api,
      user: { login: index === 0 ? "studio-lab" : "researcher", id: index + 21, type: "User" },
      state: "open",
      labels: [],
      created_at: "2026-02-17T00:00:00Z",
      body: [
        "<!-- t3-community:v1 -->",
        String.fromCharCode(96).repeat(3) + "json",
        JSON.stringify({ format: "t3-addon", version: 1, addon }),
        String.fromCharCode(96).repeat(3),
      ].join("\n"),
    }));
    await browser.route("https://t3-community-gallery.vercel.app/api/gallery**", async (route) =>
      route.fulfill({
        json: { entries: [], more: false },
        headers: { "Access-Control-Allow-Origin": "*" },
      }),
    );
    await browser.route(api + "/issues**", async (route) => {
      const url = new URL(route.request.url);
      const data = url.search
        ? fixtures
        : fixtures.find((f) => url.pathname.endsWith("/" + f.number));
      await route.fulfill({ json: data ?? null, headers: { "Access-Control-Allow-Origin": "*" } });
    });
    await button("Dashboard").first().click();
    await screen.getByTestId("dashboard-grid").waitFor();
    await nav("Community").click();
    await button("Show GitHub listings").click();
    await button("Decision brief").waitFor();
    await app.screenshot("community-browse");
    await button("Skills").click();
    await button("Ready to share").waitFor({ state: "hidden" });
    await button("Decision brief").click();
    await action("Add to dashboard").waitFor();
    await app.screenshot("community-review");
    await action("Add to dashboard").click();
    await screen.getByRole("heading", "Decision brief", { exact: true }).waitFor();
    await browser.reload();
    const installed = screen.getByRole("region", "Decision brief", { exact: true });
    await installed.getByRole("button", "Card details").click();
    await dialog.getByRole("link", "Open on GitHub").waitFor();
    await app.screenshot("community-installed");
    await browser.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await installed.getByRole("button", "Use in chat").click();
    await screen.getByTestId("composer-editor").waitFor();
    expect(
      await browser.evaluate(
        () => document.querySelector('[data-testid="composer-editor"]')?.textContent ?? "",
      ),
    ).toContain("reversible test");
    expect(
      await browser.evaluate(() => document.querySelectorAll("[data-user-message-body]").length),
    ).toBe(0);
    await browser.keyboard.press("Control+Alt+d");
    await nav("Community").click();
    await button("Show GitHub listings").click();
    await button("Ready to share").waitFor();
    await browser.setViewport({ width: 390, height: 845 });
    await button("Decision brief").waitFor();
    await app.screenshot("community-compact");
    await button("Ready to share").click();
    await action("Add to dashboard").waitFor();
    expect(
      await browser.evaluate(() =>
        Array.from(document.querySelectorAll('[role="dialog"] button,[role="dialog"] a')).every(
          (el) => {
            const rect = el.getBoundingClientRect();
            return rect.width === 0 || (rect.left >= -1 && rect.right <= innerWidth + 1);
          },
        ),
      ),
    ).toBe(true);
    await app.screenshot("community-compact-preview");
    await browser.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await browser.setViewport({ width: 1390, height: 875 });
    await button("Share add-on").click();
    await action("New add-on").click();
    await dialog.getByRole("textbox", "Name", { exact: true }).fill("Mix feedback");
    await dialog
      .getByRole("textbox", "Description", { exact: true })
      .fill("Turn listening notes into a short revision plan.");
    await dialog
      .getByRole("textbox", "Instructions", { exact: true })
      .fill(
        "Group the notes I provide by song section. Suggest one edit per section and a way to check the result on headphones.",
      );
    await action("Save and review").click();
    await action("Share via GitHub").click();
    await dialog.getByRole("checkbox", "Confirm public sharing").click();
    await dialog.getByRole("link", "Open GitHub draft").waitFor();
    expect(
      await browser.evaluate(() => {
        const url = new URL(document.querySelector<HTMLAnchorElement>('[role="dialog"] a')!.href);
        return (
          url.pathname === "/iiConick/t3-community-gallery/issues/new" &&
          url.searchParams.get("body")?.includes("Mix feedback") === true
        );
      }),
    ).toBe(true);
    await app.screenshot("community-share");
  },
);
