import { money } from "../lib/money";
import type { Slot } from "./slots";

type Props = { basket: number; slot?: Slot };

export function OrderSummary({ basket, slot }: Props) {
  const fee = slot?.fee ?? 0;
  return (
    <dl>
      <Row label="Basket" value={money(basket)} />
      {slot && <Row label="Delivery" value={money(fee)} />}
      <Row label="Total" value={money(basket + fee)} />
    </dl>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
