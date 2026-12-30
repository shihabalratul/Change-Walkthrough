export function money(amount: number) {
  return "£" + amount.toFixed(2);
}

export function feeLabel(fee: number) {
  return fee === 0 ? "Free" : money(fee);
}
