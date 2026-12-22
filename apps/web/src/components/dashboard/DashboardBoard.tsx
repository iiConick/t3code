import { useGT } from "gt-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  GripVerticalIcon,
  Maximize2Icon,
  Minimize2Icon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { EntryIcon } from "./parts";
import { DashboardWidget } from "./DashboardWidgets";
import { moveCard, type Card } from "./dashboard.logic";
import type { Space } from "./useDashboard";

export function DashboardBoard({ space }: { space: Space }) {
  const gt = useGT();
  const { board, editing, change } = space;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (editing && over) change((b) => moveCard(b, String(active.id), String(over.id)));
      }}
    >
      <SortableContext items={board.cards.map((c) => c.id)} strategy={rectSortingStrategy}>
        <div
          className="grid auto-rows-auto grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
          ref={space.revealAddedCards}
          data-testid="dashboard-grid"
        >
          {board.cards.map((card, index) => (
            <Tile key={card.id} space={space} card={card} index={index} />
          ))}
          {editing ? (
            <button
              type="button"
              onClick={() => space.visit("gallery")}
              className={cn(
                "flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-input p-4 text-sm font-medium text-muted-foreground outline-none hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                !board.cards.length && "col-span-full",
              )}
            >
              <PlusIcon className="size-5" />
              {gt`Browse add-ons`}
            </button>
          ) : null}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function Tile({ card, index, space }: { card: Card; index: number; space: Space }) {
  const gt = useGT();
  const { board, catalog, editing, change } = space;
  const item = catalog.entries.get(card.id);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, disabled: !editing });
  if (!item || (!space.project && !editing && (card.id === "recent" || card.id === "tools")))
    return null;
  const move = (delta: number) =>
    change((b) => moveCard(b, card.id, b.cards[index + delta]?.id ?? card.id));
  const resize = card.wide ? gt`Make compact` : gt`Make wide`;
  const inspect = () => space.show({ mode: "inspect", entry: item });
  return (
    <section
      ref={setNodeRef}
      aria-label={item.name}
      tabIndex={-1}
      data-card-id={item.id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex min-h-36 min-w-0 scroll-m-4 flex-col rounded-xl border bg-card p-4 shadow-xs/5 outline-none focus:ring-2 focus:ring-inset focus:ring-primary/60",
        card.wide && "@xl:col-span-2",
        isDragging && "relative z-10 shadow-lg ring-2 ring-ring",
        editing && "border-input",
      )}
    >
      {editing ? (
        <div className="-mx-1 mb-3 flex flex-wrap items-center gap-1 border-b pb-2">
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={gt`Drag card`}
            className="mr-auto flex size-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
          >
            <GripVerticalIcon className="size-4" />
          </button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            disabled={index === 0}
            aria-label={gt`Move earlier`}
            title={gt`Move earlier`}
            onClick={() => move(-1)}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            disabled={index === board.cards.length - 1}
            aria-label={gt`Move later`}
            title={gt`Move later`}
            onClick={() => move(1)}
          >
            <ArrowDownIcon />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={resize}
            title={resize}
            onClick={() =>
              change((b) => ({
                ...b,
                cards: b.cards.map((c) => (c.id === card.id ? { ...c, wide: !c.wide } : c)),
              }))
            }
          >
            {card.wide ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-destructive"
            aria-label={gt`Remove from dashboard`}
            title={gt`Remove from dashboard`}
            onClick={() => space.remove(item)}
          >
            <XIcon />
          </Button>
        </div>
      ) : null}
      <div className="mb-3 flex items-center gap-2.5">
        <EntryIcon item={item} />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold" dir="auto">
          {item.name}
        </h2>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Card details`}
          title={gt`Card details`}
          onClick={inspect}
        >
          <EllipsisIcon />
        </Button>
      </div>
      <DashboardWidget item={item} space={space} />
    </section>
  );
}
