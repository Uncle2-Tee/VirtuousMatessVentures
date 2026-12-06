export const PAYMENT_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

export const PAYMENT_STATUSES = new Set(PAYMENT_STATUS_OPTIONS.map(({ value }) => value));

const paymentStatusLabels = Object.fromEntries(PAYMENT_STATUS_OPTIONS.map(({ value, label }) => [value, label]));

export function getPaymentStatusLabel(status) {
  return paymentStatusLabels[status] || status.replaceAll("_", " ");
}
