import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "../components/dashboard/Dashboard";
import { dashboardSearch } from "../components/studio/studioRoute";
export const Route = createFileRoute("/_chat/dashboard")({
  pendingMinMs: 0,
  validateSearch: dashboardSearch,
  component: Dashboard,
});
