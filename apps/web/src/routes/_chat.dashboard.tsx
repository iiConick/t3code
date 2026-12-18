import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "../components/dashboard/Dashboard";

export const Route = createFileRoute("/_chat/dashboard")({
  validateSearch: (raw: Record<string, unknown>): { view?: "gallery" | "community" } =>
    raw.view === "gallery" || raw.view === "community" ? { view: raw.view } : {},
  component: Dashboard,
});
