import {
  listingPath,
  MAX_BYTES,
  MAX_RECORDS,
  validSummary,
  exact,
  packageOf,
  PAGE_SIZE,
  readPackage,
  validateAddon,
  versionMaterial,
} from "./package.js";

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => {
  $(id).hidden = !on;
};
const text = (id, value) => {
  $(id).textContent = value;
  $(id).hidden = !value;
};
const keyName = "t3-community.publisher.v1";
const hex = (bytes) => Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
const sha = async (s) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
const randomKey = () => hex(crypto.getRandomValues(new Uint8Array(32)));
let items = [],
  shown = PAGE_SIZE,
  filter = "all",
  myId = null;
let selected = null,
  working = false,
  authoring = false,
  revision = 0;
const controller = { current: null };
const messages = {
  invalid:
    "Check the file or fields. Use one valid skill or checklist with a name, description and plain text.",
  steps: "Use 1 to 32 checklist steps, up to 240 characters each.",
  secret: "This may include a credential. Remove it before sharing.",
  path: "Replace personal home-directory paths with placeholders before sharing.",
  size: "Choose a smaller add-on file, up to 256 KB.",
  missing: "This listing has been removed or is unavailable. Saved copies are unaffected.",
  changed: "The listing no longer matches this link. Check the current version before downloading.",
  rate: "The daily contribution limit has been reached. Please try again tomorrow.",
  creator_limit: "You have 24 active listings. Unlist an old one before sharing another.",
  owner: "Only the browser profile that published this add-on can remove it.",
  duplicate:
    "This add-on is already in the gallery. Search for its name to share the existing link.",
  blocked: "The gallery cannot accept this listing.",
  full: "The gallery is full. Please try again later.",
  storage: "Allow local storage in this browser to keep your publishing key.",
  offline: "The gallery is unavailable. Check your connection and try again.",
};
const explain = (e) =>
  Object.hasOwn(messages, e?.message) ? messages[e.message] : messages.offline;
const label = (addon) => (addon.kind === "skill" ? "Skill" : "Checklist");
const creator = (source) => (source.publisherId === 1 ? "Gallery team" : "@" + source.publisher);
const owned = (source) => source.publisherId === myId;
async function identity(create = false) {
  try {
    let key = localStorage.getItem(keyName);
    if (!key && create) {
      key = randomKey();
      localStorage.setItem(keyName, key);
    }
    if (!key && !create) return null;
    if (!/^[a-f0-9]{64}$/.test(key) || localStorage.getItem(keyName) !== key) throw new Error();
    myId = parseInt((await sha("t3-gallery-creator:v1:" + key)).slice(0, 12), 16) + 2;
    return key;
  } catch {
    if (create) throw new Error("storage");
    return null;
  }
}
async function api(query, body, key) {
  const res = await fetch("/api/gallery" + query, {
    method: body ? "POST" : "GET",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(16000),
    ...(body
      ? {
          headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const value = await res.json();
  if (!res.ok) throw new Error(value?.error || "offline");
  return value;
}
function validSource(source) {
  return (
    exact(source, ["id", "number", "channel", "publisher", "publisherId", "createdAt"]) &&
    source.channel === "gallery" &&
    Number.isSafeInteger(source.number) &&
    source.number > 0 &&
    Number.isSafeInteger(source.publisherId) &&
    source.publisherId > 0 &&
    source.publisherId <= 0x1000000000001 &&
    source.publisher ===
      (source.publisherId === 1
        ? "gallery"
        : "maker-" + (source.publisherId - 2).toString(16).padStart(12, "0")) &&
    typeof source.id === "string" &&
    /^[0-9a-f]{64}$/.test(source.id) &&
    typeof source.createdAt === "string" &&
    Number.isFinite(Date.parse(source.createdAt))
  );
}
async function verify(record, expected) {
  const { source, addon } = record ?? {};
  if (
    !exact(record, ["source", "addon"]) ||
    !validSource(source) ||
    validateAddon(addon) ||
    (expected !== undefined && source.number !== expected) ||
    source.id !== (await sha(versionMaterial(source.number, source.publisherId, addon)))
  )
    throw new Error("invalid");
  return record;
}
async function fetchListing(number, id) {
  const entry = await verify(await api("?number=" + number), number);
  if (id && id !== entry.source.id) throw new Error("changed");
  return entry;
}

function svg(name) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("class", "icon");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(icon.namespaceURI, "use");
  use.setAttribute("href", "#i-" + name);
  icon.append(use);
  return icon;
}
function span(className, ...children) {
  const el = document.createElement("span");
  el.className = className;
  el.append(...children);
  return el;
}
function card({ source, addon }) {
  const starter = source.publisherId === 1;
  const [tone, glyph] =
    (starter &&
      [
        null,
        ["violet", "help"],
        ["coral", "rocket"],
        ["teal", "code"],
        ["blue", "note"],
        ["amber", "bug"],
        ["violet", "wand"],
      ][source.number]) ||
    (addon.kind === "skill" ? ["blue", "note"] : ["teal", "list"]);
  const el = document.createElement("button");
  el.className = "card";
  el.setAttribute("aria-label", "Review " + addon.name + " by " + creator(source));
  const title = span("card-name", addon.name),
    copy = span("card-copy", addon.description);
  title.dir = copy.dir = "auto";
  el.append(
    span(
      "card-top",
      span("badge " + tone, svg(glyph)),
      span("card-tag", svg("bookmark"), label(addon)),
    ),
    title,
    copy,
    span(
      "card-bottom",
      span("author", svg("layers"), span("", creator(source))),
      span("review", "Review", svg("arrow")),
    ),
  );
  el.addEventListener("click", () => openListing(source.number, source.id));
  return el;
}
function render() {
  const needle = $("search").value.trim().toLowerCase();
  const visible = items.filter(
    ({ addon, source }) =>
      (filter === "all" || filter === addon.kind || (filter === "mine" && owned(source))) &&
      [addon.name, addon.description, creator(source), "#" + source.number].some((v) =>
        v.toLowerCase().includes(needle),
      ),
  );
  $("cards").replaceChildren(...visible.slice(0, shown).map(card));
  text(
    "status",
    visible.length
      ? ""
      : filter === "mine" && !needle
        ? "You haven’t shared any add-ons in this browser."
        : "No matching add-ons. Try another search or filter.",
  );
  for (const button of document.querySelectorAll("[data-type]"))
    button.setAttribute("aria-pressed", String(button.dataset.type === filter));
  show("more", shown < visible.length);
}
async function load() {
  const id = ++revision;
  show("retry", false);
  try {
    const batch = await api("?index=1");
    if (id !== revision) return;
    if (
      !Array.isArray(batch.entries) ||
      batch.entries.length > MAX_RECORDS ||
      batch.more !== false ||
      !batch.entries.every(
        (row) =>
          exact(row, ["addon", "source"]) && validSource(row.source) && validSummary(row.addon),
      ) ||
      new Set(batch.entries.map((row) => row.source.number)).size !== batch.entries.length
    )
      throw new Error("invalid");
    items = batch.entries;
    shown = PAGE_SIZE;
    render();
  } catch (e) {
    if (id === revision) {
      text("status", explain(e));
      show("retry");
    }
  }
}
$("retry").onclick = load;
$("more").onclick = () => {
  const previous = shown;
  shown += PAGE_SIZE;
  render();
  $("cards").children[previous]?.focus({ preventScroll: true });
};
$("search").oninput = () => {
  shown = PAGE_SIZE;
  render();
};
for (const button of document.querySelectorAll("[data-type]"))
  button.onclick = () => {
    filter = button.dataset.type;
    shown = PAGE_SIZE;
    render();
  };

const sheet = $("sheet");
function panel(which, title) {
  controller.current = null;
  for (const id of ["preview", "editor", "install"]) show(id, id === which);
  text("feedback", "");
  text("receipt", "");
  show("latest", false);
  $("sheet-title").textContent = title;
  $("sheet-title").dir = "auto";
  if (!sheet.open) sheet.showModal();
  sheet.querySelector(".body").scrollTop = 0;
  $("close").focus();
}
function dismiss() {
  if (working) return;
  if (
    authoring &&
    ["name", "description", "content"].some((id) => $(id).value) &&
    !confirm("Discard this unpublished draft?")
  )
    return;
  authoring = false;
  selected = null;
  controller.current = null;
  sheet.close();
  if (location.pathname !== "/") history.replaceState(null, "", "/");
  document.title = "Add-on gallery · iiConick Community";
}
sheet.oncancel = (e) => {
  e.preventDefault();
  dismiss();
};
$("close").onclick = $("help-done").onclick = dismiss;
$("how").onclick = () => panel("install", "How to install");
function busy(value) {
  working = value;
  for (const id of ["publish", "edit", "close", "download", "creator-action", "confirm-action"])
    $(id).disabled = value;
  $("publish").disabled = value || !$("consent").checked;
}
function review(record, receipt = "") {
  const { source, addon } = record;
  panel("preview", addon.name);
  selected = record;
  $("consent").checked = false;
  show("read", !!source);
  show("approval", !source);
  text(
    "byline",
    label(addon) + " · " + (source ? creator(source) + " · #" + source.number : "Public preview"),
  );
  $("about").textContent = addon.description;
  $("instructions").replaceChildren();
  if (addon.kind === "checklist") {
    const list = document.createElement("ol");
    for (const line of addon.content.split(/\r?\n/)) {
      if (line.trim()) {
        const item = document.createElement("li");
        item.textContent = line.trim();
        list.append(item);
      }
    }
    $("instructions").append(list);
  } else $("instructions").textContent = addon.content;
  text("receipt", receipt);
  show("manual", false);
  show("confirm-action", false);
  $("copy").replaceChildren(svg("copy"), "Copy link");
  if (source) {
    $("creator-action").textContent = owned(source) ? "Unlist my add-on" : "Report this listing";
    document.title = addon.name + " · iiConick Community";
    history.replaceState(null, "", listingPath(source));
  }
  busy(false);
}
async function openListing(number, id) {
  panel(null, "Checking listing…");
  const current = {};
  controller.current = current;
  try {
    const record = await fetchListing(number, id);
    if (controller.current === current) review(record);
  } catch (e) {
    if (controller.current !== current) return;
    panel(null, "Listing unavailable");
    text("feedback", explain(e));
    if (e.message === "changed") {
      show("latest");
      $("latest").onclick = () => openListing(number);
    }
  }
}

function edit() {
  panel("editor", "Share add-on");
  $("text-label").textContent =
    $("kind").value === "skill" ? "Instructions" : "Steps, one per line";
  $("name").focus();
}
$("share").onclick = () => {
  $("editor").reset();
  authoring = true;
  edit();
};
$("kind").onchange = () => {
  $("text-label").textContent =
    $("kind").value === "skill" ? "Instructions" : "Steps, one per line";
};
$("pick").onclick = () => $("file").click();
$("file").onchange = async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  try {
    if (file.size > MAX_BYTES) throw new Error("size");
    const addon = readPackage(
      new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
    );
    if (!authoring || $("editor").hidden) return;
    if (
      ["name", "description", "content"].some((id) => $(id).value) &&
      !confirm("Replace your draft with this add-on?")
    )
      return;
    for (const id of ["kind", "name", "description", "content"]) $(id).value = addon[id];
    edit();
  } catch (e) {
    text("feedback", e.message === "size" ? messages.size : messages.invalid);
  }
};
$("editor").onsubmit = (e) => {
  e.preventDefault();
  const addon = {
    name: $("name").value.trim(),
    kind: $("kind").value,
    description: $("description").value.trim(),
    content: $("content").value,
  };
  const problem = validateAddon(addon);
  if (problem) {
    text("feedback", messages[problem]);
    return;
  }
  review({ addon });
};
$("edit").onclick = edit;
$("consent").onchange = () => busy(working);
$("publish").onclick = async () => {
  if (!authoring || working || selected?.source || !selected?.addon || !$("consent").checked)
    return;
  busy(true);
  text("feedback", "");
  try {
    const key = await identity(true);
    const record = await verify(
      await api("", { action: "publish", addon: selected.addon, confirm: true }, key),
    );
    if (
      !owned(record.source) ||
      JSON.stringify(packageOf(record.addon)) !== JSON.stringify(packageOf(selected.addon))
    )
      throw new Error("invalid");
    authoring = false;
    $("editor").reset();
    $("search").value = "";
    filter = "mine";
    review(record, "Published. Share the link below. You can unlist it from Mine in this browser.");
    await load();
  } catch (e) {
    text("feedback", explain(e));
  } finally {
    busy(false);
  }
};
$("copy").onclick = async () => {
  const target = location.origin + listingPath(selected.source);
  try {
    await navigator.clipboard.writeText(target);
    $("copy").textContent = "Link copied";
  } catch {
    $("manual").value = target;
    show("manual");
    $("manual").select();
  }
};
$("download").onclick = async () => {
  if (working || !selected?.source) return;
  busy(true);
  text("feedback", "");
  try {
    const { source } = selected;
    const record = await fetchListing(source.number, source.id);
    const bytes = new Blob([JSON.stringify(packageOf(record.addon), null, 2) + "\n"], {
      type: "application/json",
    });
    if (bytes.size > MAX_BYTES) throw new Error("size");
    const url = URL.createObjectURL(bytes);
    const a = document.createElement("a");
    a.download = "community-" + source.number + ".t3addon.json";
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    text("receipt", "Import this file in Dashboard → Add-ons → Import.");
  } catch (e) {
    text("feedback", explain(e));
  } finally {
    busy(false);
  }
};
$("creator-action").onclick = () => {
  const remove = owned(selected.source);
  text(
    "receipt",
    remove
      ? "Unlist this add-on for everyone? Installed copies will keep working."
      : "Send the listing number to the gallery maintainer for review? No message or contact information is included.",
  );
  $("confirm-action").textContent = remove ? "Confirm unlisting" : "Send report";
  show("confirm-action");
};
$("confirm-action").onclick = async () => {
  if (working || !selected?.source) return;
  const { source } = selected;
  const remove = owned(source);
  busy(true);
  try {
    const key = await identity(!remove);
    if (!key) throw new Error("owner");
    const result = await api(
      "",
      { action: remove ? "unlist" : "report", number: source.number, id: source.id },
      key,
    );
    if (result.ok !== true) throw new Error("invalid");
    if (remove) {
      busy(false);
      dismiss();
      items = items.filter((row) => row.source.number !== source.number);
      render();
      await load();
      text("status", "Listing removed. Saved copies still work.");
    } else {
      text("receipt", "Report sent to the gallery maintainer.");
      show("confirm-action", false);
    }
  } catch (e) {
    text("feedback", explain(e));
  } finally {
    busy(false);
  }
};

await identity();
void load();
if (location.pathname !== "/") {
  const match = /^\/add-ons\/([1-9][0-9]{0,13})$/.exec(location.pathname);
  const pin = /^#t3-addon-([0-9a-f]{64})$/.exec(location.hash);
  if (!match || (location.hash && !pin)) {
    panel(null, "Invalid link");
    text("feedback", "Check the full link or find the listing in the gallery.");
  } else void openListing(Number(match[1]), pin?.[1]);
}
