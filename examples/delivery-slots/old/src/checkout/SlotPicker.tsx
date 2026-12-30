import { useState } from "react";
import { book } from "./api";
import type { Slot } from "./slots";

type Props = {
  slots: Slot[];
  slot?: Slot;
  onPick: (id: string) => void;
  onBooked: (slot: Slot) => void;
};

export function SlotPicker({ slots, slot, onPick, onBooked }: Props) {
  const [error, setError] = useState("");

  async function confirm() {
    if (!slot) return;
    if (slot.full) return setError("That slot is full. Pick another.");
    if (await book(slot.id)) onBooked(slot);
    else setError("Booking failed. Try again.");
  }

  return (
    <section>
      <h2>Delivery slot</h2>
      <select value={slot?.id} onChange={e => onPick(e.target.value)}>
        <option>Choose a slot</option>
        {slots.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      {error && <p role="alert">{error}</p>}
      <button disabled={!slot} onClick={confirm}>Confirm slot</button>
    </section>
  );
}
