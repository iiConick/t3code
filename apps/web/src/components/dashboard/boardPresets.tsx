import { useGT } from "gt-react";
import {
  AudioWaveformIcon,
  BookOpenTextIcon,
  BriefcaseBusinessIcon,
  CodeXmlIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
} from "lucide-react";
import { BoardTheme } from "./dashboard.logic";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const marks = {
  default: { Icon: LayoutDashboardIcon, style: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  engineering: {
    Icon: CodeXmlIcon,
    style: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  },
  research: {
    Icon: BookOpenTextIcon,
    style: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  audio: { Icon: AudioWaveformIcon, style: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  career: {
    Icon: BriefcaseBusinessIcon,
    style: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
  blank: { Icon: ListChecksIcon, style: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
} as const;

export function BoardMark({
  theme = "default",
  small = false,
}: {
  theme?: BoardTheme | undefined;
  small?: boolean;
}) {
  const { Icon, style } = marks[theme];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg",
        style,
        small ? "size-6" : "size-9",
      )}
    >
      <Icon className={small ? "size-3.5" : "size-5"} />
    </span>
  );
}

export function ThemePicker({
  theme,
  select,
  template,
}: {
  theme: BoardTheme;
  select: (theme: BoardTheme) => void;
  template: boolean;
}) {
  const gt = useGT();
  const names = {
    default: gt`Starter`,
    engineering: gt`Engineering`,
    research: gt`Research`,
    audio: gt`Music`,
    career: gt`Job search`,
    blank: gt`Blank`,
  };
  return (
    <div
      className="space-y-2"
      role="group"
      aria-label={template ? gt`Starting layout` : gt`Dashboard icon`}
    >
      <p className="font-medium">{template ? gt`Starting layout` : gt`Dashboard icon`}</p>
      <div className={template ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "flex flex-wrap gap-2"}>
        {BoardTheme.literals.map((key) => {
          const control = (
            <button
              key={key}
              type="button"
              aria-label={names[key]}
              aria-pressed={theme === key}
              onClick={() => select(key)}
              className={cn(
                "flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                template ? "p-2" : "p-1",
                theme === key ? "border-ring bg-accent" : "border-transparent",
              )}
            >
              <BoardMark theme={key} small={template} />
              {template ? <span className="min-w-0 break-words text-sm">{names[key]}</span> : null}
            </button>
          );
          return template ? (
            control
          ) : (
            <SharedTooltipTrigger key={key} label={names[key]} render={control} />
          );
        })}
      </div>
    </div>
  );
}
