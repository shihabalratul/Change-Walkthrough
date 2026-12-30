import { useEffect, useState } from "react";
import { fetchSlots } from "./api";

export type Slot = { id: string; label: string; fee: number; full: boolean };

export function useSlots() {
  const [slots, setSlots] = useState<Slot[]>([]);
  useEffect(() => {
    const load = () => fetchSlots().then(setSlots);
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);
  return slots;
}
