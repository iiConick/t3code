import { assert, describe, it } from "@effect/vitest";
import { expect, vi } from "vite-plus/test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import { createClient } from "electron-updater/out/providerFactory.js";
import { COMMUNITY_FEED, communityFeed, communityTarget } from "./communityFeed.ts";
import { DesktopUpdates } from "./DesktopUpdates.ts";
import { makeHarness } from "./updatesTestHarness.ts";

const appUpdateYml = "provider: generic\nurl: " + COMMUNITY_FEED + "\nchannel: stable\n";
const platforms = [
  { platform: "win32", arch: "x64", name: "windows-x64.exe", manifest: "stable.yml" },
  { platform: "linux", arch: "x64", name: "linux-x64.AppImage", manifest: "stable-linux.yml" },
  {
    platform: "linux",
    arch: "arm64",
    name: "linux-arm64.AppImage",
    manifest: "stable-linux-arm64.yml",
  },
] as const;

describe("iiConick stable updates", () => {
  it.each(platforms)(
    "follows $manifest to its exact tagged installer",
    async ({ platform, arch, name, manifest }) => {
      const target = communityTarget(platform, arch);
      assert.equal(target, name);
      const url =
        "https://github.com/iiConick/t3code/releases/download/iiconick-v2.0.1/iiConick-Code-2.0.1-" +
        name;
      const file = { url, sha512: "A".repeat(86) + "==", size: 7200 };
      const info = { version: "2.0.1", files: [file] };
      const paths: string[] = [];
      const request = async ({ path, hostname }: { path: string; hostname: string }) => {
        paths.push(hostname + path.split("?")[0]);
        return JSON.stringify(info);
      };
      type Args = Parameters<typeof createClient>;
      vi.stubEnv("TEST_UPDATER_ARCH", arch);
      try {
        const provider = createClient(
          communityFeed(target!),
          { channel: "stable", isAddNoCacheQuery: true } as unknown as Args[1],
          { executor: { request }, platform, isUseMultipleRangeRequest: true } as Args[2],
        );
        const latest = await provider.getLatestVersion();
        assert.deepEqual(paths, [
          "github.com/iiConick/t3code/releases/latest/download/" + manifest,
        ]);
        assert.equal(provider.resolveFiles(latest)[0]?.url.href, url);
        assert.equal(provider.isUseMultipleRangeRequest, false);
        for (const invalid of [
          { url: "https://example.org/fake.exe" },
          { sha512: "" },
          { size: 0 },
          { url: url.replace("iiconick-v2.0.1", "v2.0.1") },
        ]) {
          info.files = [{ ...file, ...invalid }];
          await expect(provider.getLatestVersion()).rejects.toThrow("Unexpected iiConick");
        }
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it.effect.each(platforms)(
    "downloads $name from the fork only and waits for install",
    ({ platform, arch }) => {
      const version = "2.0.1";
      const harness = makeHarness({
        community: true,
        appUpdateYml,
        platform,
        arch,
        appVersion: "2.0.0",
        env: { APPIMAGE: platform === "linux" ? "/test/iiConick.AppImage" : undefined },
        checkForUpdates: Effect.sync(() => harness.emit("update-available", { version })),
        downloadUpdate: Effect.sync(() => harness.emit("update-downloaded", { version })),
      });
      return Effect.scoped(
        Effect.gen(function* () {
          const updates = yield* DesktopUpdates;
          yield* updates.configure;
          const feed = harness.feedUrls()[0];
          assert.equal(typeof feed === "string" ? feed : feed?.provider, "custom");
          assert.equal(
            (yield* updates.setChannel("nightly").pipe(Effect.flip))._tag,
            "DesktopUpdateChannelManagedError",
          );
          yield* TestClock.adjust("15 seconds");
          assert.equal(harness.checkCount(), 1);
          assert.equal(harness.channel(), "stable");
          assert.isTrue(harness.differentialDisabled());
          assert.equal(harness.downloadCount(), 1);
          assert.equal((yield* updates.getState).downloadedVersion, version);
          assert.equal(harness.quitAndInstalls(), 0);
        }),
      ).pipe(Effect.provide(Layer.merge(TestClock.layer(), harness.layer)));
    },
  );
  it.effect.each([
    { platform: "linux", appUpdateYml, packageType: "deb" },
    { platform: "darwin", appUpdateYml },
    { platform: "win32", arch: "arm64", appUpdateYml },
    { platform: "win32", appUpdateYml: "provider: github\nowner: pingdotgg\nrepo: t3code" },
    { platform: "win32", appUpdateYml, env: { T3CODE_DISABLE_AUTO_UPDATE: "true" } },
  ] as const)("leaves $platform unavailable when unsupported, misdirected or blocked", (opts) => {
    const harness = makeHarness({ ...opts, community: true });
    return Effect.scoped(
      Effect.gen(function* () {
        const updates = yield* DesktopUpdates;
        yield* updates.configure;
        assert.equal((yield* updates.getState).status, "disabled");
        yield* TestClock.adjust("1 hour");
        assert.equal(harness.checkCount(), 0);
      }),
    ).pipe(Effect.provide(Layer.merge(TestClock.layer(), harness.layer)));
  });
});
