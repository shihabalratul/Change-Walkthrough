import type { Slot } from "./slots";

export async function fetchSlots(): Promise<Slot[]> {
  const res = await fetch("/api/slots");
  return res.json();
}

// The server does not check that the slot is still free.
export async function book(slotId: string): Promise<boolean> {
  const res = await fetch("/api/bookings", {
    method: "POST",
    body: JSON.stringify({ slotId }),
  });
  return res.ok;
}
