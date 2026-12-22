import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { inspectSurface } from "../studio/studioRoute";
import { useGT } from "gt-react";
import { SquarePenIcon } from "lucide-react";
import { SidebarMenuButton } from "../ui/sidebar";

export function SidebarDashboardShortcut({
  active,
  open,
  newLocal,
  shortcut,
}: {
  active: boolean;
  newLocal: () => void;
  shortcut: string | null | undefined;
  open: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- register the opt-in component picker alongside the global dashboard shortcut
  useEffect(() => {
    function inspect(event: MouseEvent) {
      if (!event.altKey || event.defaultPrevented || !(event.target instanceof Element)) return;
      event.preventDefault();
      const surface = inspectSurface(event.target, window.location.pathname);
      void navigate({ to: "/dashboard", search: { view: "improve", surface } });
    }
    document.addEventListener("contextmenu", inspect, true);
    return () => document.removeEventListener("contextmenu", inspect, true);
  }, [navigate]);
  return (
    <div className="flex items-center not-pointer-fine:mt-5">
      <SidebarMenuButton
        type="button"
        variant="shortcut"
        isActive={active}
        className="relative isolate min-w-0 flex-1 not-pointer-fine:overflow-visible"
        aria-current={active ? "page" : undefined}
        aria-label={gt`New chat`}
        title={shortcut ? gt`New chat (${{ shortcut }})` : gt`New chat`}
        onClick={(event) => (event.shiftKey ? newLocal() : open())}
      >
        <SquarePenIcon aria-hidden />
        <span className="truncate">{gt`New chat`}</span>
        <span aria-hidden className="absolute -inset-y-2.5 inset-x-0 -z-10 pointer-fine:hidden" />
      </SidebarMenuButton>
    </div>
  );
}
