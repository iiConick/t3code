export const sections = [
  "missions",
  "parallel",
  "workflows",
  "control",
  "playground",
  "research",
  "apps",
  "improve",
] as const;
export type Section = (typeof sections)[number];
export function isSection(id: unknown): id is Section {
  return sections.some((section) => section === id);
}
export type DashboardSearch = {
  view?: "gallery" | "community" | Section;
  studioProject?: string;
  surface?: string;
};
const surfaces = {
  sidebar: "apps/web/src/components/sidebar",
  composer: "apps/web/src/components/chat/ChatComposer.tsx",
  chat: "apps/web/src/components/ChatView.tsx",
  settings: "apps/web/src/components/settings",
  dashboard: "apps/web/src/components/dashboard",
  studio: "apps/web/src/components/studio",
  brain: "apps/web/src/components/chat/ProjectBrain.tsx",
  skills: "apps/web/src/components/chat/SkillStudio.tsx",
  palette: "apps/web/src/components/CommandPalette.tsx",
  toolbar: "apps/web/src/components/WorkspacePageHeader.tsx",
  controls: "apps/web/src/components/ui",
};
export const surfaceEntries = Object.entries(surfaces);
export function sourceFor(name: string) {
  return surfaceEntries.find(([k]) => k === name)?.[1];
}
export function dashboardSearch(raw: Record<string, unknown>): DashboardSearch {
  const view = raw.view;
  if (view === "gallery" || view === "community") return { view };
  if (!isSection(view)) return {};
  return {
    view,
    ...(typeof raw.studioProject === "string" && raw.studioProject.length <= 512
      ? { studioProject: raw.studioProject }
      : {}),
    ...(view === "improve" && typeof raw.surface === "string" && sourceFor(raw.surface)
      ? { surface: raw.surface }
      : {}),
  };
}
export function inspectSurface(target: Element, path: string) {
  if (target.closest("[data-sidebar], [data-slot=sidebar]")) return "sidebar";
  if (target.closest("[data-studio]")) return "studio";
  if (target.closest("[data-slot=dialog-content] input, [data-slot=select-trigger]"))
    return "controls";
  if (path.includes("/settings")) return "settings";
  if (path.includes("/dashboard")) return "dashboard";
  if (target.closest("[contenteditable=true],form,[data-lexical-editor]")) return "composer";
  if (target.closest("header")) return "toolbar";
  return "chat";
}
