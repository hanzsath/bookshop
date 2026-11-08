export function parseMoneyToCents(value: string | number): number {
  const normalized = String(value).trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return Number.NaN;
  }

  const [whole, fraction = ''] = normalized.split('.');
  const cents =
    Number(whole) * 100 + Number((fraction + '00').slice(0, 2));

  return Number.isSafeInteger(cents) ? cents : Number.NaN;
}

export function formatCents(cents: number): string {
  return Number.isSafeInteger(cents)
    ? (cents / 100).toFixed(2)
    : '—';
}

export interface SaleMoneyLine {
  item: {
    sellingPrice: string | number;
  };
  quantity: number;
}

export function calculateSubtotalCents(
  lines: readonly SaleMoneyLine[],
): number {
  return lines.reduce((sum, line) => {
    const unitPriceCents = parseMoneyToCents(line.item.sellingPrice);

    return sum + unitPriceCents * line.quantity;
  }, 0);
}

export function isValidSaleQuantity(quantity: number): boolean {
  return Number.isSafeInteger(quantity) && quantity >= 1;
}

export function isValidPackingCharge(
  value: string,
  enabled: boolean,
): boolean {
  if (!enabled) {
    return true;
  }

  const normalized = value.trim();
  const cents = parseMoneyToCents(normalized);

  return (
    normalized !== '' &&
    Number.isSafeInteger(cents) &&
    cents >= 0 &&
    cents <= 10_000_000
  );
}
