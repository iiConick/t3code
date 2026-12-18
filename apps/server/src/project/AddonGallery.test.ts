// oxlint-disable effecttsgo/node-builtin-import -- Exercise the real shared registry and on-disk verification.
import { expect, it } from "@effect/vitest";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";
import { galleryRequest } from "./AddonGallery.ts";

const addon = {
  kind: "skill",
  name: "Release review",
  description: "Summarize the planned release",
  content: "Compare the supported platforms.",
} as const;
const list = { action: "list" } as const;
async function fixture(test: (dir: string) => Promise<void>) {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-gallery-"));
  try {
    await test(dir);
  } finally {
    await NodeFSP.rm(dir, { recursive: true, force: true });
  }
}

it("shares only a text snapshot, blocks removal by another publisher and allows host moderation", async () => {
  await fixture(async (dir) => {
    const project = await galleryRequest(dir, "session-one", false, { action: "publish", addon });
    expect(project.entries[0]?.canUnlist).toBe(true);
    const peer = await galleryRequest(dir, "session-two", false, list);
    const entry = peer.entries[0]!;
    expect(entry).toEqual({ addon, canUnlist: false, id: project.entries[0]!.id });
    expect(await NodeFSP.readFile(NodePath.join(dir, "addon-gallery.json"), "utf8")).not.toContain(
      "session-one",
    );
    const remove = { action: "unlist", id: entry.id } as const;
    await expect(galleryRequest(dir, "session-two", false, remove)).rejects.toThrow(/publisher/);
    expect((await galleryRequest(dir, "admin", true, remove)).entries).toEqual([]);
    expect(entry.addon).toEqual(addon);
  });
});

it("serializes publishers on separate connections, refuses a name collision and supports unlisting", async () => {
  await fixture(async (dir) => {
    const attempts = await Promise.allSettled(
      [addon, { ...addon, name: " RELEASE REVIEW " }, { ...addon, kind: "checklist" as const }].map(
        (item) => galleryRequest(dir, "one", false, { action: "publish", addon: item }),
      ),
    );
    expect(attempts.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    const state = await galleryRequest(dir, "one", false, list);
    expect(state.entries).toHaveLength(2);
    expect(
      (await galleryRequest(dir, "one", false, { action: "unlist", id: state.entries[0]!.id }))
        .entries,
    ).toHaveLength(1);
  });
});

it("refuses malformed checklists, corrupt files and external links", async () => {
  await fixture(async (dir) => {
    await expect(
      galleryRequest(dir, "one", false, {
        action: "publish",
        addon: { ...addon, kind: "checklist", content: "Step\n".repeat(33) },
      }),
    ).rejects.toThrow();
    const file = NodePath.join(dir, "addon-gallery.json");
    await NodeFSP.writeFile(file, "unreadable");
    await expect(galleryRequest(dir, "one", false, { action: "publish", addon })).rejects.toThrow();
    expect(await NodeFSP.readFile(file, "utf8")).toBe("unreadable");
    await NodeFSP.link(file, NodePath.join(dir, "other"));
    await expect(galleryRequest(dir, "one", false, list)).rejects.toThrow(/permissions/);
  });
});
