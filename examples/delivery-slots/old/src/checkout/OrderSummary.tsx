import { money } from "../lib/money";
import type { Slot } from "./slots";

type Props = { basket: number; booked?: Slot };

export function OrderSummary({ basket, booked }: Props) {
  const fee = booked?.fee ?? 0;
  return (
    <dl>
      <Row label="Basket" value={money(basket)} />
      {booked && <Row label="Delivery" value={money(fee)} />}
      {booked && <Row label="Total" value={money(basket + fee)} />}
    </dl>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
