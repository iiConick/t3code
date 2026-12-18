// Match the copy in all localized bundles without regenerating the translation
// IDs. Internal schemes, storage keys, provider IDs and license files stay intact.
export const communityRelease = process.env.IICONICK_RELEASE === "1";
export const communityBuildDefines = {
  __IICONICK_RELEASE__: JSON.stringify(communityRelease),
};

export const communityBrandPlugins = communityRelease
  ? [
      {
        name: "iiconick:product-copy",
        renderChunk(source: string) {
          if (!source.includes("T3 Code") && !source.includes("t3.codes/download")) return null;
          return {
            code: source
              .replaceAll("T3 Code (Beta)", "iiConick Code")
              .replace(/T3 Code\b/g, "iiConick Code")
              .replaceAll(
                "https://t3.codes/download",
                "https://github.com/iiConick/t3code/releases/latest",
              ),
            map: null,
          };
        },
      },
    ]
  : [];
