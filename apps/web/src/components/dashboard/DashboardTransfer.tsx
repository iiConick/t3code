import { useState } from "react";
import { useGT } from "gt-react";
import { CheckIcon, DownloadIcon, PlusIcon } from "lucide-react";
import { randomUUID } from "../../lib/utils";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { BoardMark } from "./boardPresets";
import { BOARD_LIMIT, CARD_LIMIT, LIBRARY_LIMIT } from "./dashboard.logic";
import {
  type DashboardFile,
  downloadFile,
  exportLayout,
  installLayout,
  planLayout,
  validLayout,
} from "./portableLayout";
import { Modal } from "./parts";
import { projectKey, type Space } from "./useDashboard";

export function DashboardTransfer({
  space,
  file,
  importing,
}: {
  space: Space;
  file: DashboardFile;
  importing: boolean;
}) {
  const gt = useGT();
  const [merge, setMerge] = useState(false);
  const [name, setName] = useState(file.name);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [error, setError] = useState("");
  const close = () => space.show(null);
  const creating = importing && !merge;
  const choices = importing
    ? planLayout(file, space.state.library, merge ? space.board : undefined)
    : file.cards.map((card, index) => ({ card, index, installed: false, id: undefined }));
  const available = choices.filter((row) => !row.installed);
  const selected = available.filter((row) => !excluded.includes(row.index));
  const value = {
    ...file,
    name: merge ? file.name : name.trim(),
    cards: selected.map((row) => row.card),
  };
  const taken =
    creating &&
    space.state.boards.some(
      (b) => (b.name || gt`My dashboard`).toLowerCase() === value.name.toLowerCase(),
    );
  const warning = taken
    ? gt`Choose a different name.`
    : creating && space.state.boards.length >= BOARD_LIMIT
      ? gt`You’ve reached the dashboard limit.`
      : merge && space.board.cards.length + selected.length > CARD_LIMIT
        ? gt`Choose fewer cards to fit this dashboard.`
        : importing &&
            space.state.library.length + selected.filter((row) => row.id === undefined).length >
              LIBRARY_LIMIT
          ? gt`Choose fewer add-ons to fit your library.`
          : error;
  const valid = validLayout(value) && !warning;
  const rows = choices.map(({ card, index, installed }) => {
    const addon = "addon" in card ? card.addon : null;
    const widget = "widget" in card ? space.catalog.entries.get(card.widget) : null;
    return {
      index,
      installed,
      name: addon?.name ?? widget?.name,
      description: addon?.description ?? widget?.description,
      text: addon?.content,
      key: JSON.stringify([addon?.name, widget?.name, index]),
    };
  });
  const confirm = () => {
    if (!valid) return;
    if (importing) {
      const target = space.project ? projectKey(space.project) : null;
      if (
        space.save((state) =>
          installLayout(state, value, target, randomUUID, merge ? space.board.id : undefined),
        )
      ) {
        close();
        space.visit("dashboard", merge ? space.board.cards.length : undefined);
      }
    } else {
      try {
        downloadFile(value.name, exportLayout(value), "dashboard");
        close();
      } catch {
        setError(gt`Choose fewer cards to keep the layout under 1 MB.`);
      }
    }
  };
  return (
    <Modal
      title={importing ? gt`Import dashboard` : gt`Export layout`}
      close={close}
      icon={<BoardMark theme={file.theme} />}
      description={
        merge
          ? gt`Review the text. New cards go at the end. Your layout, notes and progress stay in place.`
          : importing
            ? gt`Review the included text. Selected cards will be added to a new private dashboard.`
            : gt`The file includes the selected add-ons and their text. Notes, checked steps, projects and chats stay private.`
      }
      footer={
        <>
          <span className="mr-auto text-xs tabular-nums text-muted-foreground">
            {available.length ? selected.length + " / " + available.length : gt`On dashboard`}
          </span>
          <Button variant="outline" onClick={close}>{gt`Cancel`}</Button>
          <Button disabled={!valid} onClick={confirm}>
            {importing ? <PlusIcon /> : <DownloadIcon />}
            {merge ? gt`Add cards` : importing ? gt`Create dashboard` : gt`Download file`}
          </Button>
        </>
      }
    >
      {importing ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={!merge ? "secondary" : "outline"}
              aria-pressed={!merge}
              onClick={() => setMerge(false)}
            >
              {!merge ? <CheckIcon /> : null}
              {gt`New dashboard`}
            </Button>
            <Button
              size="sm"
              variant={merge ? "secondary" : "outline"}
              aria-pressed={merge}
              onClick={() => setMerge(true)}
            >
              {merge ? <CheckIcon /> : null}
              {gt`Current dashboard`}
            </Button>
          </div>
          {merge ? (
            <div className="flex items-center gap-2">
              <BoardMark theme={space.board.theme} />
              <span className="truncate font-medium" dir="auto">
                {space.title}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
      {!merge ? (
        <label className="flex flex-col gap-2 font-medium">
          {gt`Dashboard name`}
          <Input
            maxLength={50}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
          />
        </label>
      ) : null}
      {warning ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {warning}
        </p>
      ) : null}
      {available.length > 1 ? (
        <div className="flex justify-end gap-2">
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={selected.length === available.length}
            onClick={() => {
              setExcluded([]);
              setError("");
            }}
          >{gt`Select all`}</Button>
          <Button
            size="xs"
            variant="ghost-muted"
            disabled={!selected.length}
            onClick={() => {
              setExcluded(available.map(({ index }) => index));
              setError("");
            }}
          >{gt`Select none`}</Button>
        </div>
      ) : null}
      <div className="divide-y rounded-lg border">
        {rows.map(({ key, name: label, index, description, text, installed }) => (
          <div key={key} className="flex items-start gap-3 p-3">
            <Checkbox
              aria-label={label}
              className="mt-0.5"
              disabled={installed}
              checked={installed || !excluded.includes(index)}
              onCheckedChange={(on) => {
                setExcluded((prev) => (on ? prev.filter((i) => i !== index) : [...prev, index]));
                setError("");
              }}
            />
            <div className="min-w-0 flex-1">
              {text ? (
                <details>
                  <summary className="cursor-pointer break-words font-medium" dir="auto">
                    {label}
                  </summary>
                  <p
                    dir="auto"
                    className="my-2 break-words text-xs leading-relaxed text-muted-foreground"
                  >
                    {description}
                  </p>
                  <pre
                    dir="auto"
                    className="max-h-52 overflow-y-auto overscroll-contain rounded-lg bg-muted/50 p-3 text-xs leading-relaxed whitespace-pre-wrap break-words"
                    tabIndex={0}
                  >
                    {text}
                  </pre>
                </details>
              ) : (
                <span className="font-medium">{label}</span>
              )}
              {installed ? (
                <p className="mt-1 text-xs text-muted-foreground">{gt`On dashboard`}</p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
