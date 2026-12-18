import { useGT } from "gt-react";
import { FolderIcon, Settings2Icon } from "lucide-react";
import { BoardMark } from "./boardPresets";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { projectKey, type Space } from "./useDashboard";

export function BoardPicker({ space, compact = false }: { space: Space; compact?: boolean }) {
  const gt = useGT();
  return (
    <Select
      value={space.board.id}
      onValueChange={(id) => {
        if (id === "manage") space.show({ mode: "boards" });
        else if (id) space.save((s) => ({ ...s, current: id }));
      }}
    >
      <SelectTrigger
        size="sm"
        variant="ghost"
        aria-label={gt`Switch dashboard`}
        className="min-w-0 max-w-full"
      >
        {compact ? null : (
          <>
            <BoardMark theme={space.board.theme} small />
            <span className="truncate" dir="auto">
              {space.title}
            </span>
          </>
        )}
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>
        {space.state.boards.map((b) => (
          <SelectItem value={b.id} key={b.id}>
            <span className="flex items-center gap-2">
              <BoardMark theme={b.theme} small />
              <span className="block max-w-60 truncate" dir="auto">
                {b.name || gt`My dashboard`}
              </span>
            </span>
          </SelectItem>
        ))}
        <SelectItem value="manage">
          <span className="flex items-center gap-2">
            <Settings2Icon />
            {gt`Manage dashboards`}
          </span>
        </SelectItem>
      </SelectPopup>
    </Select>
  );
}

export function ProjectPicker({ space }: { space: Space }) {
  const gt = useGT();
  return (
    <Select
      value={space.project ? projectKey(space.project) : null}
      disabled={!space.projects.length}
      onValueChange={(value) => {
        const next = space.projects.find((p) => projectKey(p) === value);
        if (next) space.select(next);
      }}
    >
      <SelectTrigger size="sm" className="min-w-0 max-w-full" aria-label={gt`Project`}>
        <FolderIcon />
        <span className="truncate" dir="auto">
          {space.project ? space.label(space.project) : gt`Select project`}
        </span>
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>
        {space.projects.map((p) => (
          <SelectItem key={projectKey(p)} value={projectKey(p)}>
            <span className="block max-w-64 truncate" dir="auto">
              {space.label(p)}
              <span className="block truncate text-xs text-muted-foreground">
                {p.workspaceRoot}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
