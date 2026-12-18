import { useState } from "react";
import { useGT } from "gt-react";
import { layoutSnapshot } from "./portableLayout";
import { CopyIcon, DownloadIcon, PlusIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Modal } from "./parts";
import { BOARD_LIMIT, newBoard, presetCards, type BoardTheme } from "./dashboard.logic";
import { ThemePicker } from "./boardPresets";
import { projectKey } from "./useDashboard";
import type { Space } from "./useDashboard";

export function DashboardSettings({ space }: { space: Space }) {
  const { board, state, title, save, show, change } = space;
  const gt = useGT();
  const close = () => show(null);
  const [mode, setMode] = useState<"settings" | "delete" | "reset" | "new" | "copy">("settings");
  const [name, setName] = useState(title);
  const [theme, setTheme] = useState<BoardTheme>(board.theme ?? "default");
  const [preset, setPreset] = useState<BoardTheme>("blank");
  const [landing, setLanding] = useState(state.landing);
  const creating = mode === "new" || mode === "copy";
  const [other, setOther] = useState("");
  const value = creating ? other : name;
  const clean = value.trim();
  const taken = state.boards.some(
    (b) =>
      (creating || b.id !== board.id) &&
      (b.name || gt`My dashboard`).toLowerCase() === clean.toLowerCase(),
  );
  const saveName = () => {
    if (!clean || taken) return;
    if (creating) {
      const id = randomUUID();
      const created = newBoard(
        id,
        clean,
        space.project ? projectKey(space.project) : board.project,
      );
      const next =
        mode === "copy"
          ? { ...created, cards: board.cards, theme }
          : { ...created, cards: presetCards(preset), theme: preset };
      if (save((s) => ({ ...s, current: id, boards: [...s.boards, next] }))) close();
    } else if (
      save((s) => ({
        ...s,
        landing,
        boards: s.boards.map((b) =>
          b.id === board.id ? { ...b, theme, name: clean === title ? b.name : clean } : b,
        ),
      }))
    )
      close();
  };
  if (mode === "delete" || mode === "reset") {
    const deleting = mode === "delete";
    const action = deleting ? gt`Delete dashboard` : gt`Reset layout`;
    return (
      <Modal
        title={action}
        description={title}
        close={close}
        footer={
          <>
            <Button variant="outline" onClick={() => setMode("settings")}>{gt`Cancel`}</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const ok = deleting
                  ? save((s) => {
                      const boards = s.boards.filter((b) => b.id !== board.id);
                      return boards.length ? { ...s, current: boards[0]!.id, boards } : s;
                    })
                  : change((b) => ({ ...b, cards: newBoard(b.id, b.name, b.project, true).cards }));
                if (ok) close();
              }}
            >
              {action}
            </Button>
          </>
        }
      >
        {deleting
          ? gt`This deletes the layout, note and progress on this dashboard. Your add-ons stay in your library.`
          : gt`Restore the starter cards and their order? Your add-ons, note and checklist progress will be kept.`}
      </Modal>
    );
  }
  return (
    <Modal
      title={
        creating ? (mode === "copy" ? gt`Copy layout` : gt`New dashboard`) : gt`Manage dashboards`
      }
      description={
        creating
          ? gt`Start with an empty scratchpad and fresh checklist progress.`
          : gt`Dashboards and library copies are saved in this profile on this device.`
      }
      close={close}
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => (creating ? setMode("settings") : close())}
          >{gt`Cancel`}</Button>
          <Button disabled={!clean || taken} onClick={saveName}>
            {creating ? gt`Create dashboard` : gt`Save`}
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-2 font-medium">
        {gt`Dashboard name`}
        <Input
          value={value}
          maxLength={50}
          onChange={(e) => (creating ? setOther : setName)(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) saveName();
          }}
        />
      </label>
      {taken ? (
        <p
          role="alert"
          className="text-sm text-destructive-foreground"
        >{gt`Choose a different name.`}</p>
      ) : null}
      {mode === "new" ? (
        <>
          <ThemePicker theme={preset} select={setPreset} template />
          {preset !== "blank" ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {presetCards(preset)
                .map((card) => space.catalog.entries.get(card.id)?.name)
                .join(" · ")}
            </p>
          ) : null}
        </>
      ) : (
        <ThemePicker theme={theme} select={setTheme} template={false} />
      )}
      {!creating ? (
        <>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            {gt`Open the dashboard on the home page`}
            <Switch checked={landing} onCheckedChange={setLanding} />
          </label>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <Button
              size="sm"
              variant="outline"
              disabled={state.boards.length >= BOARD_LIMIT}
              onClick={() => setMode("new")}
            >
              <PlusIcon />
              {gt`New dashboard`}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={state.boards.length >= BOARD_LIMIT}
              onClick={() => setMode("copy")}
            >
              <CopyIcon />
              {gt`Copy layout`}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!board.cards.length}
              onClick={() =>
                show({
                  mode: "transfer",
                  importing: false,
                  file: layoutSnapshot({ ...board, theme }, state.library, clean || title),
                })
              }
            >
              <DownloadIcon />
              {gt`Export layout`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode("reset")}>
              <RotateCcwIcon />
              {gt`Reset layout`}
            </Button>
            {state.boards.length > 1 ? (
              <Button size="sm" variant="ghost-destructive" onClick={() => setMode("delete")}>
                <Trash2Icon />
                {gt`Delete dashboard`}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </Modal>
  );
}
