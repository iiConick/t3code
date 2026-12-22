import {
  createContext,
  use,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { BookMarkedIcon, FilesIcon, LayoutGridIcon, ListChecksIcon } from "lucide-react";
import { useGT } from "gt-react";
import { BookOpenIcon, BrainIcon, PanelsTopLeftIcon, type LucideIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Menu, MenuTrigger, MenuItem, MenuPopup } from "../ui/menu";
import { useBrainActions } from "./ProjectBrain";
import { useSkillStudio } from "./SkillStudio";

type Library = {
  open: (tab: "skills" | "learning" | "dashboard") => void;
  count: number;
  quiet: boolean;
  reviewSkill: (text: string) => void;
};
type Reference = { open: () => void };
type Tools = {
  library: Library | null;
  references: Reference | null;
  setLibrary: Dispatch<SetStateAction<Library | null>>;
  setReferences: Dispatch<SetStateAction<Reference | null>>;
};
const ProjectToolsContext = createContext<Tools | null>(null);
export function useProjectTools() {
  return use(ProjectToolsContext);
}

export function ProjectToolsProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [references, setReferences] = useState<Reference | null>(null);
  return (
    <ProjectToolsContext value={{ library, setLibrary, references, setReferences }}>
      {children}
    </ProjectToolsContext>
  );
}

function Tool({
  icon: Icon,
  title,
  detail,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <MenuItem onClick={onClick} aria-label={title}>
      <Icon aria-hidden />
      <span className="flex min-w-0 flex-col gap-0.5 py-1 whitespace-normal">
        <span className="font-medium">{title}</span>
        <span className="text-xs leading-4 text-muted-foreground">{detail}</span>
      </span>
    </MenuItem>
  );
}

export function ProjectTools({ server }: { server: boolean }) {
  const gt = useGT();
  const brain = useBrainActions();
  const studio = useSkillStudio();
  const skills = server ? studio : null;
  const tools = useProjectTools();
  const library = tools?.library;
  const refs = tools?.references;
  if (!brain && !skills && !library && !refs) return null;
  const label = gt`Project tools`;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="ghost-muted"
            className="[-webkit-app-region:no-drag]"
            aria-label={label}
            title={label}
          />
        }
      >
        <PanelsTopLeftIcon />
        <span className="hidden md:inline">{label}</span>
        {library?.count ? (
          <span className="rounded-full bg-info/15 px-1.5 text-xs text-info-foreground">
            {library.count}
          </span>
        ) : null}
      </MenuTrigger>
      <MenuPopup align="end" className="w-[min(20rem,90vw)]">
        {brain ? (
          <Tool
            icon={BrainIcon}
            title={gt`Second Brain`}
            detail={gt`Save project notes and pin facts for future chats.`}
            onClick={() => brain.open("notes")}
          />
        ) : null}
        {refs ? (
          <Tool
            icon={FilesIcon}
            title={gt`References`}
            detail={gt`Add local files and insert matching passages as you type.`}
            onClick={refs.open}
          />
        ) : null}
        {library ? (
          <Tool
            icon={BookMarkedIcon}
            title={gt`My skills`}
            detail={gt`Turn a useful prompt into reusable instructions.`}
            onClick={() => library.open("skills")}
          />
        ) : null}
        {library ? (
          <Tool
            icon={ListChecksIcon}
            title={gt`Skill reviews`}
            detail={gt`Check repeated feedback and approve suggested changes.`}
            onClick={() => library.open("learning")}
          />
        ) : null}
        {library ? (
          <Tool
            icon={LayoutGridIcon}
            title={gt`Project widgets`}
            detail={gt`Track feeds and numbers for this project.`}
            onClick={() => library.open("dashboard")}
          />
        ) : null}
        {skills ? (
          <Tool
            icon={BookOpenIcon}
            title={gt`Manage skills`}
            detail={gt`Edit skill files and review changes before saving.`}
            onClick={() => skills(null)}
          />
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
