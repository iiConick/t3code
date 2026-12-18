import { GenericProvider } from "electron-updater/out/providers/GenericProvider.js";

const RELEASES = "https://github.com/iiConick/t3code/releases";
export const COMMUNITY_FEED = RELEASES + "/latest/download/";
export const COMMUNITY_MANUAL =
  "Install iiConick Code updates manually from " + RELEASES + "/latest.";

type GenericOptions = ConstructorParameters<typeof GenericProvider>;

export function communityTarget(platform: NodeJS.Platform, arch: string) {
  if (platform === "win32" && arch === "x64") return "windows-x64.exe";
  if (platform === "linux" && (arch === "x64" || arch === "arm64")) return `linux-${arch}.AppImage`;
  return null;
}

// GitHub's "latest" redirect selects a manifest. Fetch the binary at its immutable version URL,
// even if a second release becomes latest between the check and the download.
export function communityFeed(target: string) {
  class ReleaseProvider extends GenericProvider {
    constructor(_config: unknown, updater: GenericOptions[1], runtime: GenericOptions[2]) {
      super({ provider: "generic", url: COMMUNITY_FEED, channel: "stable" }, updater, {
        ...runtime,
        isUseMultipleRangeRequest: false,
      });
    }
    override async getLatestVersion() {
      const result = await super.getLatestVersion();
      const file = result?.files?.[0];
      if (
        typeof result?.version !== "string" ||
        !/^\d+\.\d+\.\d+$/.test(result.version) ||
        !Array.isArray(result.files) ||
        result.files.length !== 1 ||
        !file ||
        file.url !==
          `${RELEASES}/download/iiconick-v${result.version}/iiConick-Code-${result.version}-${target}` ||
        typeof file.sha512 !== "string" ||
        !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) ||
        typeof file.size !== "number" ||
        !Number.isSafeInteger(file.size) ||
        file.size <= 0 ||
        "packages" in result
      )
        throw new Error("Unexpected iiConick Code update manifest. " + COMMUNITY_MANUAL);
      return result;
    }
  }
  return { provider: "custom" as const, updateProvider: ReleaseProvider };
}
