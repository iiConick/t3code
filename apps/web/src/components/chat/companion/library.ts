import { describe, embed } from "./ollama";
import { chunks, type Collection, type Passage, type Picture } from "./retrieval";

const maxBytes = 32 * 1024 * 1024;
const maxPassages = 2048;
const maxPictures = 120;

function emptyCollection(): Collection {
  return { passages: [], pictures: {} };
}

export async function collectionStore(
  scope: string,
  value?: Collection | null,
): Promise<Collection> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("companion-references", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("projects");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("Database busy"));
  });
  try {
    return await new Promise<Collection>((resolve, reject) => {
      const tx = db.transaction("projects", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("projects");
      const read = value === undefined ? store.get(scope) : null;
      if (value === null) store.delete(scope);
      else if (value !== undefined) store.put(value, scope);
      tx.oncomplete = () =>
        resolve(value ?? (read?.result as Collection | undefined) ?? emptyCollection());
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function supported(name: string) {
  if (
    /(^|\/)(?:\.|node_modules\/|dist\/|build\/|vendor\/|secrets?[./]|credentials[./]|id_rsa)/iu.test(
      name,
    )
  )
    return false;
  return /\.(?:pdf|png|jpe?g|webp|mdx?|txt|rst|tex|ts[x]?|[cm]?jsx?|py|rs|go|java|cpp|h|cs|css|html|json|ya?ml|toml|csv|sql)$/iu.test(
    name,
  );
}

function encode(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Image unavailable"))),
      "image/jpeg",
      0.84,
    );
  });
}

async function picture(canvas: HTMLCanvasElement): Promise<Picture> {
  const thumb = document.createElement("canvas");
  const scale = Math.min(1, 360 / Math.max(canvas.width, canvas.height));
  thumb.width = Math.max(1, Math.round(canvas.width * scale));
  thumb.height = Math.max(1, Math.round(canvas.height * scale));
  thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return { thumbnail: thumb.toDataURL("image/jpeg", 0.76), file: await encode(canvas) };
}

async function importDocument(
  file: File,
  source: string,
  signal: AbortSignal,
  room: number,
): Promise<Collection> {
  const { openPdf } = await import("../../files/pdfDocument");
  const task = openPdf(await file.arrayBuffer());
  const result = emptyCollection();
  const cancel = () => void task.destroy().catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const pdf = await task.promise;
    if (pdf.numPages > room) throw new Error("Too many pages");
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(i);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(2, 1280 / Math.max(size.width, size.height)),
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const key = `${source}#page=${i}`;
      result.pictures[key] = await picture(canvas);
      const content = (await page.getTextContent()).items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .trim();
      const entries = chunks(source, content || `Page ${i}`, i);
      for (const entry of entries) result.passages.push({ ...entry, picture: key });
      page.cleanup();
      if (result.passages.length > maxPassages) throw new Error("Too much text");
    }
    return result;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!signal.aborted) await task.destroy();
  }
}

async function readSelected(file: File, source: string, signal: AbortSignal, room: number) {
  if (/\.pdf$/iu.test(source)) return importDocument(file, source, signal, room);
  const result = emptyCollection();
  if (/\.(jpe?g|png|webp)$/iu.test(source)) {
    if (!room) throw new Error("Too many pictures");
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1440 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    result.pictures[source] = await picture(canvas);
    result.passages.push({ source, location: "1", body: file.name, picture: source });
  } else {
    if (file.size > 1024 * 1024) throw new Error("File too large");
    const body = await file.text();
    if (body.includes("\0")) throw new Error("Binary file");
    result.passages = chunks(source, body);
  }
  return result;
}

function imagesSize(pictures: Record<string, Picture>) {
  return Object.values(pictures).reduce((sum, row) => sum + row.file.size, 0);
}

export async function importFiles(
  files: File[],
  original: Collection,
  signal: AbortSignal,
  progress: (completed: number, total: number) => void,
) {
  let next = original;
  let skipped = 0;
  let imported = 0;
  for (const file of files) {
    signal.throwIfAborted();
    const source = file.webkitRelativePath || file.name;
    if (!supported(source) || file.size > maxBytes || imported >= 250) {
      skipped++;
      continue;
    }
    progress(imported + skipped, files.length);
    const kept = next.passages.filter((p) => p.source !== source);
    const pictures: Record<string, Picture> = {};
    for (const p of kept) {
      if (p.picture && next.pictures[p.picture]) pictures[p.picture] = next.pictures[p.picture]!;
    }
    const selected = await readSelected(
      file,
      source,
      signal,
      maxPictures - Object.keys(pictures).length,
    ).catch(() => null);
    signal.throwIfAborted();
    if (
      !selected?.passages.length ||
      kept.length + selected.passages.length > maxPassages ||
      imagesSize(pictures) + imagesSize(selected.pictures) > maxBytes
    ) {
      skipped++;
      continue;
    }
    imported++;
    next = {
      passages: [...kept, ...selected.passages],
      pictures: { ...pictures, ...selected.pictures },
    };
  }
  return { next, skipped, imported };
}

export async function enrich(
  collection: Collection,
  signal: AbortSignal,
  progress: (completed: number, total: number) => void,
) {
  const passages: Passage[] = collection.passages.map((passage) => ({ ...passage }));
  const figures = passages.filter(
    (p) => p.picture && (p.location === "1" || /^Page \d+$/u.test(p.body)),
  );
  let noVision = false;
  for (const [index, entry] of figures.entries()) {
    signal.throwIfAborted();
    const image = collection.pictures[entry.picture!];
    if (!image) continue;
    progress(index, figures.length + passages.length);
    const caption = await describe(image.thumbnail, null, signal).catch(() => null);
    if (caption === null) {
      noVision = true;
      break;
    }
    entry.body = caption;
    delete entry.vector;
  }
  const missing = passages.filter((entry) => !entry.vector);
  for (let i = 0; i < missing.length; i += 12) {
    signal.throwIfAborted();
    progress(
      passages.length - missing.length + i + figures.length,
      passages.length + figures.length,
    );
    const batch = missing.slice(i, i + 12);
    const vectors = await embed(
      batch.map((p) => `${p.source}\n${p.body}`),
      signal,
    );
    for (const [j, entry] of batch.entries()) entry.vector = vectors[j]!;
  }
  return { collection: { passages, pictures: collection.pictures }, noVision };
}
