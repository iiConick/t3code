import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const root = NodePath.resolve(import.meta.dirname, "..");
const server = NodePath.join(root, "apps/server/dist");
const client = NodePath.join(server, "client");
const desktop = NodePath.join(root, "apps/desktop/dist-electron");
const read = (file) => NodeFS.readFileSync(file, "utf8");

function checkModules(directory, extension, markers) {
  const missing = new Set(markers);
  for (const file of NodeFS.readdirSync(directory, { recursive: true })) {
    if (!file.endsWith(extension)) continue;
    const source = read(NodePath.join(directory, file));
    for (const marker of missing) {
      if (source.includes(marker)) missing.delete(marker);
    }
    if (missing.size === 0) return;
  }
  NodeAssert.fail("Missing in " + directory + ": " + [...missing].join(", "));
}

NodeAssert.match(read(NodePath.join(client, "index.html")), /<title>iiConick Code/);
NodeAssert.deepEqual(
  NodeFS.readFileSync(NodePath.join(client, "icon-192x192.png")),
  NodeFS.readFileSync(NodePath.join(root, "assets/prod/t3-black-web-icon-192x192.png")),
);
checkModules(NodePath.join(client, "assets"), ".js", [
  "t3-community-gallery.vercel.app",
  "data-studio",
  "syncPublish",
  "iiConick Code is an unofficial fork",
  "https://chatgpt.com/dots",
  "https://github.com/iiConick/t3code/releases/latest",
]);
checkModules(server, ".mjs", [
  "addons.gallery",
  "syncInstall",
  "studio-missions",
  "Download iiConick Code updates from github.com/iiConick/t3code/releases.",
]);
checkModules(desktop, ".cjs", [
  ".iiconick-code",
  "HOME:?}/.iiconick-code",
  "IICONICK_HOME",
  "io.github.iiconick.code",
  "Unexpected iiConick Code update manifest.",
]);
console.log(
  "Verified iiConick desktop identity, gallery client, server methods and update guards.",
);
