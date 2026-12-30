import { feeLabel } from "../lib/money";
import type { Slot } from "./slots";

type Props = { slot: Slot; picked: boolean; onPick: (id: string) => void };

export function SlotButton({ slot, picked, onPick }: Props) {
  return (
    <button
      disabled={slot.full}
      aria-pressed={picked}
      onClick={() => onPick(slot.id)}
    >
      {slot.label}
      <span>{slot.full ? "Full" : feeLabel(slot.fee)}</span>
    </button>
  );
}
