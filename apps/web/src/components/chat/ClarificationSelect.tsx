import { useGT } from "gt-react";
import type { ClarificationStyle } from "@t3tools/contracts";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "../ui/select";

export function ClarificationSelect(props: {
  value: ClarificationStyle | null;
  canInherit?: boolean;
  onChange: (value: ClarificationStyle | null) => void;
}) {
  const gt = useGT();
  const options = [
    ...(props.canInherit ? ([{ value: "inherit", label: gt`Use chat setting` }] as const) : []),
    { value: "independent", label: gt`Independent` },
    { value: "balanced", label: gt`Balanced` },
    { value: "collaborative", label: gt`Collaborative` },
    { value: "manual", label: gt`Manual` },
  ] as const;
  const selected = props.value ?? "inherit";
  return (
    <Select
      value={selected}
      onValueChange={(val) => {
        const match = options.find((item) => item.value === val);
        if (match) props.onChange(match.value === "inherit" ? null : match.value);
      }}
    >
      <SelectTrigger
        size="sm"
        className="w-auto min-w-0 max-w-full"
        aria-label={gt`Clarification style`}
      >
        <SelectValue>{options.find((item) => item.value === selected)?.label}</SelectValue>
      </SelectTrigger>
      <SelectPopup align="end" alignItemWithTrigger={false}>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
