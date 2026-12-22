import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import { chatGPTDotName } from "../../browser/useChatGPTDot";
import { SidebarNavigationSettings } from "./SidebarNavigationSettings";

const STORAGE_KEY = "t3code:hidden-navigation-entries:v1";

function withCleanHiddenEntries(): Disposable {
  localStorage.removeItem(STORAGE_KEY);
  return {
    [Symbol.dispose]() {
      localStorage.removeItem(STORAGE_KEY);
    },
  };
}

describe("SidebarNavigationSettings", () => {
  it("toggles entries from the menu and resets hidden entries", async () => {
    using _cleanup = withCleanHiddenEntries();
    await page.viewport(900, 600);
    await using screen = await render(<SidebarNavigationSettings />);

    const total = chatGPTDotName ? 4 : 3;
    const trigger = screen.getByRole("button", {
      name: `Navigation entries: ${total} of ${total} on`,
    });
    await expect.element(trigger).toBeVisible();
    await userEvent.click(trigger);

    const updatesItem = page.getByRole("menuitemcheckbox", { name: "Updates" });
    await expect.element(updatesItem).toHaveAttribute("aria-checked", "true");
    await userEvent.click(updatesItem);
    await expect.element(updatesItem).toHaveAttribute("aria-checked", "false");

    await expect
      .element(
        screen.getByRole("button", { name: `Navigation entries: ${total - 1} of ${total} on` }),
      )
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    const resetButton = screen.getByRole("button", { name: "Show all navigation entries" });
    await expect.element(resetButton).toBeVisible();
    await userEvent.click(resetButton);

    await expect
      .element(screen.getByRole("button", { name: `Navigation entries: ${total} of ${total} on` }))
      .toBeVisible();
    await expect.element(resetButton).not.toBeInTheDocument();
  });
});
