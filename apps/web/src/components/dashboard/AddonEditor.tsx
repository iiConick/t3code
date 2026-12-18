import { useId, useState } from "react";
import { useGT } from "gt-react";
import { ADDON_TEXT_LIMIT, type DashboardAddon } from "@t3tools/contracts";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { isLocal, portable, type Entry } from "./catalog";
import { replaceLocal, sameAddon, validAddon } from "./dashboard.logic";
import { Modal } from "./parts";
import type { Space } from "./useDashboard";

const field = "flex flex-col gap-1.5 font-medium";
const hint = "text-xs font-normal leading-relaxed text-muted-foreground";
export function AddonEditor({
  space,
  initial,
  forCommunity = false,
  publicCopy,
}: {
  space: Space;
  initial: Entry | null;
  forCommunity?: boolean;
  publicCopy?: { cancel: () => void; review: (addon: DashboardAddon) => void };
}) {
  const gt = useGT();
  const hintId = useId();
  const editing = !publicCopy && initial !== null && isLocal(initial);
  const start = initial?.addon ?? {
    name: "",
    description: "",
    content: "",
    kind: "skill" as const,
  };
  const [value, setValue] = useState<DashboardAddon>(start);
  const [discard, setDiscard] = useState(false);
  const addon = { ...value, name: value.name.trim(), description: value.description.trim() };
  const ready: boolean = validAddon(addon);
  const checklist = value.kind === "checklist";
  const cancel = () =>
    publicCopy
      ? publicCopy.cancel()
      : space.show(
          initial
            ? { mode: "inspect", entry: initial }
            : forCommunity
              ? { mode: "choose-public" }
              : null,
        );
  const close = () => {
    if (!sameAddon(start, value)) setDiscard(true);
    else cancel();
  };
  const save = () => {
    if (!ready) return;
    if (publicCopy) {
      publicCopy.review(addon);
      return;
    }
    if (editing) {
      if (space.save((s) => replaceLocal(s, initial.id, addon))) space.show(null);
    } else {
      if (space.saveCopy(addon, "custom"))
        space.show(
          forCommunity ? { mode: "public", entry: portable("draft", "file", addon) } : null,
        );
    }
  };
  if (discard)
    return (
      <Modal
        title={gt`Discard changes?`}
        description={addon.name || gt`New add-on`}
        close={() => setDiscard(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setDiscard(false)}>{gt`Keep editing`}</Button>
            <Button variant="destructive" onClick={cancel}>{gt`Discard`}</Button>
          </>
        }
      >
        {gt`Your changes haven’t been saved.`}
      </Modal>
    );
  return (
    <Modal
      title={
        publicCopy
          ? gt`Edit public copy`
          : editing
            ? gt`Edit add-on`
            : initial
              ? gt`Customize a copy`
              : gt`New add-on`
      }
      description={
        publicCopy
          ? gt`Only the public draft changes. Your private copy stays the same.`
          : editing
            ? gt`Changes apply to this copy on all your dashboards. Shared versions stay the same.`
            : forCommunity
              ? gt`Save a private copy on this dashboard. You can review it before publishing.`
              : gt`Save a private copy and add it to the selected dashboard.`
      }
      close={close}
      footer={
        <>
          <Button variant="outline" onClick={close}>{gt`Cancel`}</Button>
          <Button disabled={!ready || (editing && sameAddon(start, addon))} onClick={save}>
            {publicCopy
              ? gt`Review public listing`
              : editing
                ? gt`Save`
                : forCommunity
                  ? gt`Save and review`
                  : gt`Save and add`}
          </Button>
        </>
      }
    >
      {!initial ? (
        <div role="group" aria-label={gt`Type`} className="flex items-center gap-2">
          {(["skill", "checklist"] as const).map((kind) => (
            <Button
              key={kind}
              variant={value.kind === kind ? "secondary" : "outline"}
              size="sm"
              aria-pressed={value.kind === kind}
              onClick={() => setValue({ ...value, kind })}
            >
              {kind === "skill" ? gt`Skill` : gt`Checklist`}
            </Button>
          ))}
        </div>
      ) : null}
      <label className={field}>
        {gt`Name`}
        <Input
          maxLength={64}
          value={value.name}
          onChange={(e) => setValue({ ...value, name: e.target.value })}
        />
      </label>
      <label className={field}>
        {gt`Description`}
        <Input
          maxLength={1024}
          value={value.description}
          onChange={(e) => setValue({ ...value, description: e.target.value })}
        />
      </label>
      <label className={field}>
        {checklist ? gt`Steps` : gt`Instructions`}
        <Textarea
          aria-label={checklist ? gt`Steps` : gt`Instructions`}
          aria-describedby={hintId}
          rows={7}
          value={value.content}
          maxLength={ADDON_TEXT_LIMIT}
          onChange={(e) => setValue({ ...value, content: e.target.value })}
        />
        <span id={hintId} className={hint}>
          {checklist
            ? gt`Enter one step per line, up to 32 steps of 240 characters each.`
            : gt`Write the prompt you want to start a chat with.`}
        </span>
      </label>
      {editing && checklist && start.content !== value.content ? (
        <p className={hint}>{gt`Changing steps resets this checklist on all dashboards.`}</p>
      ) : null}
      {!ready && addon.content.trim() && addon.name && addon.description ? (
        <p role="alert" className="text-destructive-foreground">
          {gt`Check the length and remove unsupported characters.`}
        </p>
      ) : null}
    </Modal>
  );
}
