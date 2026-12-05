export const ORDER_STATUS_OPTIONS = [
  { value: "awaiting_payment", label: "Awaiting payment" },
  { value: "awaiting_momo_payment", label: "Awaiting Mobile Money payment" },
  { value: "payment_review", label: "Payment received · Awaiting processing" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

export const ORDER_STATUSES = new Set(ORDER_STATUS_OPTIONS.map(({ value }) => value));

const orderStatusLabels = Object.fromEntries(ORDER_STATUS_OPTIONS.map(({ value, label }) => [value, label]));

export function getOrderStatusLabel(status) {
  return orderStatusLabels[status] || status.replaceAll("_", " ");
}
