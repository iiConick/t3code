// The gallery accepts data only. It never loads code, images, links, tool settings or author metadata from a package.
export const MAX_BYTES = 256000;
export const PAGE_SIZE = 20;
export const MAX_RECORDS = 750;
export const NAMESPACE = "t3-community-gallery:v1";
export function exact(x, names) {
  return (
    x !== null &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === names.length &&
    names.every((key) => Object.hasOwn(x, key))
  );
}
const printable = (s, max) =>
  typeof s === "string" &&
  s.length <= max &&
  s.trim().length > 0 &&
  !/[\p{Cs}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(s);
export function validSummary(item) {
  return (
    exact(item, ["kind", "name", "description"]) &&
    ["skill", "checklist"].includes(item.kind) &&
    printable(item.name, 64) &&
    !/[\r\n\t]/.test(item.name) &&
    item.name === item.name.trim() &&
    printable(item.description, 1024) &&
    item.description === item.description.trim()
  );
}
export function validateAddon(item) {
  if (!exact(item, ["kind", "name", "description", "content"])) return "invalid";
  const { kind, name, description, content } = item;
  if (!validSummary({ kind, name, description }) || !printable(content, 48000)) return "invalid";
  if (item.kind === "checklist") {
    const steps = content
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!steps.length || steps.length > 32 || steps.some((s) => s.length > 240)) return "steps";
  }
  const text = [name, description, content].join("\n");
  if (
    /(?:-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-|ant-)?|xox[baprs]-)[a-zA-Z0-9_-]{16,}|\bAKIA[A-Z0-9]{16}\b|(?:\b[a-z][\w+.-]{0,31}:\/\/)[^/\s:@]+:[^/\s@]+@|\bBearer\s+[\w.+/-]{16,}|\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|password)["']?\s*[:=]\s*["']?[A-Za-z0-9_+./=-]{10,})/i.test(
      text,
    )
  )
    return "secret";
  if (
    /(?:[A-Z]:[\\/]Users[\\/]|(?:^|[\s("'`=])\/(?:home|Users)\/)[^/\\<>\r\n]+(?:[\\/]|$)/im.test(
      text,
    )
  )
    return "path";
  if (new TextEncoder().encode(JSON.stringify(packageOf(item), null, 2)).byteLength > MAX_BYTES)
    return "size";
  return null;
}
export function packageOf({ kind, name, description, content }) {
  return { format: "t3-addon", version: 1, addon: { kind, name, description, content } };
}
export function readPackage(text) {
  const value = JSON.parse(text);
  if (
    !exact(value, ["format", "version", "addon"]) ||
    value.format !== "t3-addon" ||
    value.version !== 1 ||
    validateAddon(value.addon)
  )
    throw new Error("invalid");
  return value.addon;
}
export function versionMaterial(number, publisherId, { kind, name, description, content }) {
  return JSON.stringify([NAMESPACE, number, publisherId, kind, name, description, content]);
}
export function listingPath(source) {
  return "/add-ons/" + source.number + "#t3-addon-" + source.id;
}
