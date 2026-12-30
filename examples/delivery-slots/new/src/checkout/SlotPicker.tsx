import { useState } from "react";
import { book } from "./api";
import { SlotButton } from "./SlotButton";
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
    if (await book(slot.id)) onBooked(slot);
    else setError("Booking failed. Try again.");
  }

  return (
    <section>
      <h2>Delivery slot</h2>
      <div className="slots">
        {slots.map(s => (
          <SlotButton key={s.id} slot={s} picked={s === slot} onPick={onPick} />
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <button disabled={!slot} onClick={confirm}>Confirm slot</button>
    </section>
  );
}
