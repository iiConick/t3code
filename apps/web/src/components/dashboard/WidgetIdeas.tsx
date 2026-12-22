import { useGT } from "gt-react";
import type { FeedKind } from "./publicBrief.logic";
import type { Space } from "./useDashboard";
import { widgetInterests } from "./widgetMaker.logic";

export interface WidgetIdea {
  title: string;
  prompt: string;
  public?: { topic: string; kind: FeedKind; research: boolean; cadence: "daily" | "six" };
}

export function useWidgetIdeas(
  space: Pick<Space, "board" | "project" | "threads">,
  widgetThreads: ReadonlySet<string>,
) {
  const gt = useGT();
  const interests = widgetInterests(
    space.project?.title ?? "",
    space.threads.filter((t) => !widgetThreads.has(t.id)).map((t) => t.title),
    space.board.theme,
  );
  const topic = interests.topic ?? gt`coding agents`;
  const city = interests.city ?? "Toronto";
  const pricing: WidgetIdea = {
    title: gt`Pricing changes`,
    prompt: gt`Track pricing and free tier changes for popular tools related to ${{ topic }}. Compare official prices and limits against dated announcements from the last month. Show the biggest verified change and who benefits.`,
  };
  const plan: WidgetIdea = {
    title: gt`Tonight in ${{ city }}`,
    prompt: gt`Plan a low-cost evening in ${{ city }}. Match a free event with sunset, weather and public transit. Check opening times and the last ride home, and include a rainy-day backup.`,
  };
  const paper: WidgetIdea = {
    title: gt`Research worth trying`,
    prompt: gt`Find one new paper relevant to ${{ topic }} from the last week with public code or data. Explain the result in plain language, the biggest caveat and a quick way to reproduce it. Link the paper and repository.`,
  };
  const workarounds: WidgetIdea = {
    title: gt`Workarounds worth building`,
    prompt: gt`Look for people sharing manual workarounds for ${{ topic }} in public discussions this month. Show the most repeated chore, a real example, and a small automation that would remove a step.`,
  };
  const companions = [
    ...(interests.city ? [plan] : []),
    ...(interests.deals ? [pricing] : []),
    ...(interests.research ? [paper] : []),
    workarounds,
    pricing,
    paper,
  ];
  return {
    topic: interests.topic,
    research: interests.research,
    secondary: interests.secondary,
    ideas: [...new Set(companions)],
  };
}
