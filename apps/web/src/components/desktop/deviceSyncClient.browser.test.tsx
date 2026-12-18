import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { type DeviceSyncResult } from "@t3tools/contracts";
import "~/index.css";
import { DashboardState, initialDashboard } from "../dashboard/dashboard.logic";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";
import { DeviceSyncSettings } from "../settings/DeviceSyncSettings";
import { attachDesktopSync, syncCommand } from "./deviceSyncClient";

const reply: DeviceSyncResult = {
  status: "active",
  folder: "Test sync",
  devices: 1,
  shared: 0,
  received: 0,
  skills: true,
  dashboards: true,
  last: "",
  warnings: [],
};
const labels = { failed: "failed", changed: "kept edit", storage: "storage error" };
const button = (name: string) => page.getByRole("button", { name, exact: true });

it("requires trust, starts without snapshots and can pause and resume", async () => {
  const actions: string[] = [];
  const key = "device-sync-create-test";
  const dispose = attachDesktopSync(
    key,
    async (input) => {
      actions.push(input.action);
      if (input.action === "status") return { ...reply, status: "off" };
      if (input.action === "configure") return { ...reply, code: "dummy-key-for-test" };
      if (input.action === "pause") return { ...reply, status: "paused" };
      return reply;
    },
    labels,
  );
  try {
    await using view = await render(<DeviceSyncSettings />);
    await button("Set up this computer").click();
    await page.getByRole("textbox", { name: "Private folder" }).fill("Test sync");
    await expect.element(button("Enable automatic sync")).toBeDisabled();
    await page.getByText(/I trust the devices/).click();
    await button("Enable automatic sync").click();
    await button("Hide key").click();
    await expect.poll(() => actions).toContain("run");
    await button("Pause").click();
    await expect.element(button("Resume")).toBeEnabled();
    await button("Resume").click();
    await expect.element(view.getByText("Automatic sync is on")).toBeVisible();
    expect(actions.slice(0, 3)).toEqual(["status", "configure", "run"]);
  } finally {
    dispose();
  }
});

it("protects edits made during background sync even without a settings page", async () => {
  const key = "device-sync-race-test";
  const started = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<DeviceSyncResult>();
  const edited = { ...initialDashboard, landing: true };
  const dispose = attachDesktopSync(
    key,
    async (input) => {
      if (input.action === "key") return { ...reply, code: "ready" };
      if (input.action !== "run") return reply;
      started.resolve();
      return pending.promise;
    },
    labels,
  );
  try {
    await started.promise;
    writeLocalStorageValue(key, edited, initialDashboard, DashboardState);
    pending.resolve({ ...reply, dashboard: JSON.stringify(initialDashboard) });
    await expect.poll(() => syncCommand({ action: "key" })).toBe("ready");
    expect(getLocalStorageItem(key, DashboardState)).toEqual(edited);
  } finally {
    dispose();
    removeLocalStorageItem(key);
  }
});
