import type { SkillDocument } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { CheckIcon, LayoutDashboardIcon } from "lucide-react";
import { Button } from "../ui/button";
import { useDashboardState } from "./dashboardState";
import { sameAddon, skillAddon } from "./dashboard.logic";

export function SaveToDashboard({ skill }: { skill: SkillDocument }) {
  const gt = useGT();
  const { state, board, saveCopy } = useDashboardState();
  const addon = skillAddon(skill);
  const existing = state.library.find((item) => sameAddon(item.addon, addon));
  const attached = existing && board.cards.some((card) => card.id === existing.id);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={!!attached}
      title={board.name || gt`My dashboard`}
      onClick={() => saveCopy(addon, "studio")}
    >
      {attached ? <CheckIcon /> : <LayoutDashboardIcon />}
      {attached ? gt`On dashboard` : gt`Add to dashboard`}
    </Button>
  );
}
