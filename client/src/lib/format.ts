export function formatCurrency(value: number | undefined | null): string {
  if (value == null || isNaN(value)) return 'Rs. 0.00';
  return `Rs. ${value.toFixed(2)}`;
}
