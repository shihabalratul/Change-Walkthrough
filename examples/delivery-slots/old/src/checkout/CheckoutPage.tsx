import { useState } from "react";
import { OrderSummary } from "./OrderSummary";
import { SlotPicker } from "./SlotPicker";
import { useSlots, type Slot } from "./slots";

export function CheckoutPage({ basket }: { basket: number }) {
  const slots = useSlots();
  const [pickedId, setPickedId] = useState<string>();
  const [booked, setBooked] = useState<Slot>();
  const slot = slots.find(s => s.id === pickedId);

  return (
    <main>
      <SlotPicker slots={slots} slot={slot} onPick={setPickedId} onBooked={setBooked} />
      <OrderSummary basket={basket} booked={booked} />
      {booked && <p>Booked for {booked.label}.</p>}
    </main>
  );
}
