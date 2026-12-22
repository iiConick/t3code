import { useGT, T, Var } from "gt-react";
import {
  ArrowDownCircleIcon,
  AudioLinesIcon,
  ChevronDownIcon,
  GaugeIcon,
  PawPrintIcon,
  PuzzleIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { chatGPTDotName } from "../../browser/useChatGPTDot";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { Button } from "../ui/button";
import { Menu, MenuCheckboxItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SKYDIVE_NAME, useSkydive } from "./SidebarSkydiveShortcut";

export function SidebarShortcuts({ settings = false }: { settings?: boolean }) {
  const gt = useGT();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  const skydive = useSkydive();
  const entries = [
    ...(skydive ? [{ id: "skydive" as const, label: SKYDIVE_NAME, Icon: AudioLinesIcon }] : []),
    { id: "usage", label: gt`Usage remaining`, Icon: GaugeIcon },
    { id: "updates", label: gt`Updates`, Icon: ArrowDownCircleIcon },
    { id: "addons", label: gt`Browse add-ons`, Icon: PuzzleIcon },
    ...(chatGPTDotName ? [{ id: "dot" as const, label: chatGPTDotName, Icon: PawPrintIcon }] : []),
  ] as const;
  const count = entries.filter(({ id }) => !hidden.includes(id)).length;
  const label = gt`Customize sidebar`;
  return (
    <Menu>
      <MenuTrigger
        render={
          settings ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-between sm:w-44"
              aria-label={gt`Navigation entries: ${{ enabled: count }} of ${{ total: entries.length }} on`}
            />
          ) : (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              aria-label={label}
              title={label}
            />
          )
        }
      >
        {settings ? (
          <>
            <T>
              <Var>{count}</Var> of <Var>{entries.length}</Var> on
            </T>
            <ChevronDownIcon />
          </>
        ) : (
          <SlidersHorizontalIcon />
        )}
      </MenuTrigger>
      <MenuPopup align="end">
        {entries.map(({ id, label, Icon }) => (
          <MenuCheckboxItem
            key={id}
            indicatorPlacement="end"
            checked={!hidden.includes(id)}
            closeOnClick={false}
            onCheckedChange={(checked) =>
              setHidden((prev) => (checked ? prev.filter((item) => item !== id) : [...prev, id]))
            }
          >
            <span className="flex items-center gap-2">
              <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              {label}
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
