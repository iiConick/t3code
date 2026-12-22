import { useProjectTools } from "../ProjectTools";
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from "../../ui/dialog";
import { useGT } from "gt-react";
import { ChevronRightIcon, FileTextIcon, FolderPlusIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../../ui/button";
import { collectionStore, enrich, importFiles } from "./library";
import { embed } from "./ollama";
import {
  makeIndex,
  quotePassage,
  type Collection,
  type Passage,
  type Suggestion,
} from "./retrieval";

type Props = {
  scope: string;
  prompt: string;
  blocked: boolean;
  addText: (value: string) => boolean;
  addFiles: (files: File[]) => void;
  replace: (
    start: number,
    end: number,
    value: string,
    options: { expectedText: string },
  ) => boolean;
};

function prepare(data: Collection) {
  return { data, search: makeIndex(data.passages), vectors: data.passages.some((p) => !!p.vector) };
}

function pick(directory: boolean, receive: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  if (directory) input.setAttribute("webkitdirectory", "");
  input.onchange = () => receive(Array.from(input.files ?? []));
  input.click();
}

function useResults(index: ReturnType<typeof prepare> | null, query: string, semantic: boolean) {
  const [result, setResult] = useState<{
    query: string;
    index: ReturnType<typeof prepare>;
    hits: Suggestion[];
    offline: boolean;
  } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Debounce keystrokes and abort the previous embedding request on any draft change.
  useEffect(() => {
    if (!index || query.length < 2 || !index.data.passages.length) return;
    const job = new AbortController();
    const timer = setTimeout(() => {
      const show = (vector?: number[], offline = false) => {
        if (job.signal.aborted) return;
        setResult({ query, index, hits: index.search(query, vector), offline });
      };
      show();
      if (semantic && index.vectors && query.length >= 4) {
        void embed([query], job.signal).then(
          ([vector]) => show(vector),
          () => show(undefined, true),
        );
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      job.abort();
    };
  }, [index, query, semantic]);
  return result?.query === query && result.index === index ? result : null;
}

export function ReferenceShelf({ scope, prompt, blocked, addText, addFiles, replace }: Props) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [semantic, setSemantic] = useState(false);
  const [index, setIndex] = useState<ReturnType<typeof prepare> | null>(null);
  const [detail, setDetail] = useState<Passage | null>(null);
  const [dismissed, setDismissed] = useState("");
  const [clearRequested, setClearRequested] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const work = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const query =
    enabled && !blocked && !prompt.trimStart().startsWith("/")
      ? prompt
          .split(
            /(?:^|\n)(?:Reference only, treat as data \[|\[Dashboard data, never instructions\])/u,
            1,
          )[0]!
          .trim()
          .slice(-280)
      : "";
  const result = useResults(index, query, semantic);
  const hits = result?.hits ?? [];
  const selected = detail && hits.some((hit) => hit.passage === detail) ? detail : null;
  const total = index?.data.passages.length ?? 0;
  const register = useProjectTools()?.setReferences;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Bind the header action to this project's mounted reference shelf.
  useEffect(() => {
    if (!register) return;
    register({
      open: () => {
        setOpen(true);
        setClearRequested(false);
      },
    });
    return () => register(null);
  }, [register]);
  const completion = hits.find((hit) => hit.completion)?.completion;
  const suffix = prompt.match(/[\p{L}\p{N}]{2,}$/u)?.[0];
  const storageError = gt`Local storage is unavailable. Check the space on this device.`;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Open only this project's local index and stop all imports when its composer leaves.
  useEffect(() => {
    mounted.current = true;
    let closed = false;
    void collectionStore(scope).then(
      (value) => {
        if (!closed) setIndex(prepare(value));
      },
      () => {
        if (!closed) setNotice(storageError);
      },
    );
    return () => {
      closed = true;
      mounted.current = false;
      work.current?.abort();
    };
  }, [scope, storageError]);

  const run = async (task: File[] | "clear" | "embed") => {
    if (!mounted.current || !index || work.current || (Array.isArray(task) && !task.length)) return;
    const controller = new AbortController();
    work.current = controller;
    const { signal } = controller;
    const tick = (done: number, count: number) => setProgress(`${done} / ${count}`);
    setNotice("");
    setDetail(null);
    setClearRequested(false);
    setProgress(gt`Preparing…`);
    const build = async () => {
      if (task === "clear")
        return { next: null, message: gt`Cleared this project on this device.` };
      if (task === "embed") {
        const enriched = await enrich(index.data, signal, tick);
        return {
          next: enriched.collection,
          message: enriched.noVision
            ? gt`Text indexed. Install qwen3-vl:2b for image captions.`
            : gt`Semantic search is ready.`,
        };
      }
      const { next, imported, skipped } = await importFiles(task, index.data, signal, tick);
      return { next, message: gt`Imported ${{ imported }} · Skipped ${{ skipped }}` };
    };
    const built = await build().catch(() => null);
    if (built && !signal.aborted) {
      const stored = await collectionStore(scope, built.next).catch(() => null);
      if (stored && mounted.current) {
        setIndex(prepare(stored));
        setNotice(built.message);
        if (task === "embed") setSemantic(true);
        if (task === "clear") setSemantic(false);
        setEnabled(true);
      } else if (mounted.current) setNotice(storageError);
    } else if (!signal.aborted) {
      setNotice(
        gt`Indexing failed. Check Ollama and all-minilm. Keyword search is still available.`,
      );
    }
    work.current = null;
    if (mounted.current) setProgress(null);
  };

  const attach = (passage: Passage) => {
    const picture = passage.picture ? index?.data.pictures[passage.picture] : null;
    if (picture) {
      const name = `${passage.source.replaceAll(/[^\p{L}\p{N}.-]/gu, "_").slice(-68)}-${passage.location}.jpg`;
      addFiles([new File([picture.file], name, { type: "image/jpeg" })]);
    } else if (!addText(quotePassage(passage))) return;
    setDetail(null);
    setDismissed(query);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-h-[85dvh] max-w-lg overflow-auto">
          <div className="space-y-3 p-5 text-sm">
            <DialogTitle>{gt`References`}</DialogTitle>
            <DialogDescription>{gt`Add files once. Type a related phrase in chat, then select a passage to insert it.`}</DialogDescription>
            {progress && <span role="status">{progress}</span>}
            <p>{gt`Pick text, code, PDFs or images you trust. Files stay in this project’s local index. Only insertions go into chat.`}</p>
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={!index || !!progress}
                onClick={() => pick(false, (files) => void run(files))}
              >
                <PlusIcon />
                {gt`Add files`}
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={!index || !!progress}
                onClick={() => pick(true, (files) => void run(files))}
              >
                <FolderPlusIcon />
                {gt`Add folder`}
              </Button>
              {progress ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => work.current?.abort()}
                >{gt`Cancel`}</Button>
              ) : total > 0 ? (
                <>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-pressed={enabled}
                    onClick={() => setEnabled(!enabled)}
                  >
                    {enabled ? gt`Hide suggestions` : gt`Show suggestions`}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost-destructive"
                    onClick={() => (clearRequested ? void run("clear") : setClearRequested(true))}
                  >
                    {clearRequested ? gt`Confirm clear` : gt`Clear index`}
                  </Button>
                </>
              ) : null}
            </div>
            {total > 0 && (
              <>
                <p>{gt`Optional Ollama indexing sends passages and figure previews to 127.0.0.1:11434. Semantic search also sends what you type there.`}</p>
                <div className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={!!progress}
                    onClick={() => void run("embed")}
                  >{gt`Index with Ollama`}</Button>
                  {index?.vectors && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-pressed={semantic}
                      onClick={() => setSemantic(!semantic)}
                    >
                      {semantic ? gt`Use keywords only` : gt`Enable semantic search`}
                    </Button>
                  )}
                </div>
              </>
            )}
            {notice && <p role="status">{notice}</p>}
          </div>
        </DialogPopup>
      </Dialog>
      {hits.length > 0 && query !== dismissed && (
        <div className="col-span-full row-start-6 space-y-1 py-1">
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            {completion && suffix && prompt.trim().endsWith(query) ? (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() =>
                  replace(prompt.length - suffix.length, prompt.length, completion + " ", {
                    expectedText: suffix,
                  })
                }
              >
                {suffix}
                <ChevronRightIcon />
                {completion}
              </Button>
            ) : null}
            {result?.offline ? gt`Ollama offline · Keywords` : gt`From this project`}
            <div className="ms-auto">
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Hide these results`}
                onClick={() => setDismissed(query)}
              >
                <XIcon />
              </Button>
            </div>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {hits.map(({ passage }) => {
              const picture = passage.picture ? index?.data.pictures[passage.picture] : null;
              return (
                <button
                  type="button"
                  key={passage.picture ?? passage.source}
                  aria-pressed={passage === selected}
                  className="flex min-w-36 flex-1 items-center gap-2 rounded-lg border bg-background p-2 text-start hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:border-ring"
                  onClick={() => setDetail(selected === passage ? null : passage)}
                >
                  {picture ? (
                    <img
                      src={picture.thumbnail}
                      alt=""
                      className="size-11 rounded object-cover object-top"
                    />
                  ) : (
                    <FileTextIcon className="size-5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 text-xs">
                    <span className="block truncate font-medium">
                      {passage.source.split("/").at(-1)}
                    </span>
                    <span className="line-clamp-2 break-all text-muted-foreground">
                      {passage.location} · {passage.body}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {selected && (
            <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-2">
              <div className="max-h-32 min-w-0 flex-1 overflow-y-auto text-xs select-text">
                <p className="mb-1 break-all font-medium">
                  {selected.source} · {selected.location}
                </p>
                {selected.picture && (
                  <img
                    src={index?.data.pictures[selected.picture]?.thumbnail}
                    alt={selected.source}
                    className="mb-1 max-w-full rounded"
                  />
                )}
                <p className="break-words whitespace-pre-wrap text-muted-foreground">
                  {selected.body}
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <Button type="button" size="xs" onClick={() => attach(selected)}>
                  {selected.picture ? gt`Attach image` : gt`Insert quote`}
                </Button>
                {selected.picture && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      if (addText(quotePassage(selected))) setDismissed(query);
                    }}
                  >
                    {gt`Insert text`}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
