import { publicTopic } from "./publicBrief.logic";
import { useDashboardState } from "./dashboardState";
import { useBriefBoard, usePublicFeed, type PublicWatch } from "./usePublicFeed";

function ScheduledFeed({ watch }: { watch: PublicWatch }) {
  usePublicFeed(publicTopic(watch.topic), watch.kind, watch.timing, true);
  return null;
}

function BoardWatches({ storageKey }: { storageKey: string }) {
  const { watches } = useBriefBoard(storageKey, null);
  return watches.map((watch) =>
    watch.timing.hidden || watch.timing.paused ? null : (
      <ScheduledFeed key={watch.kind + watch.topic} watch={watch} />
    ),
  );
}

// Explicit free watches stay current while the user is reading a conversation.
export default function PublicWatches() {
  const { state, key } = useDashboardState();
  return state.boards.map((board) => (
    <BoardWatches key={board.id} storageKey={key + ":" + board.id} />
  ));
}
