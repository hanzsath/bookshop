export interface SaleEditLineInput {
  itemId: string;
  quantity: number;
  unitPrice: string;
}

const maximumMoneyValue = 9999999999.99;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validMoney(value: string, maximum = maximumMoneyValue): boolean {
  if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(value.trim())) return false;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= maximum;
}

export function validateSaleEditForm(input: {
  studentNumber: string;
  barcode: string;
  fullName: string;
  notes: string;
  packingCharge: string;
  packingChargeEnabled: boolean;
  lines: readonly SaleEditLineInput[];
  activeItemIds: ReadonlySet<string>;
}): string | null {
  const studentNumber = input.studentNumber.trim();
  const barcode = input.barcode.trim();
  const fullName = input.fullName.trim();

  if (!studentNumber || studentNumber.length > 50) {
    return 'Student number is required and must be 50 characters or fewer.';
  }
  if (barcode.length > 100) return 'Barcode must be 100 characters or fewer.';
  if (fullName.length > 200) return 'Full name must be 200 characters or fewer.';
  if (!validMoney(input.packingCharge, 100000)) {
    return 'Packing charge must be between Rs. 0 and Rs. 100,000 with no more than 2 decimal places.';
  }
  if (!input.packingChargeEnabled && Number(input.packingCharge) !== 0) {
    return 'Packing charge is disabled for this company.';
  }
  if (input.lines.length === 0) return 'A sale must include at least one item.';

  for (let index = 0; index < input.lines.length; index += 1) {
    const line = input.lines[index];
    if (
      !uuidPattern.test(line.itemId) ||
      !input.activeItemIds.has(line.itemId)
    ) {
      return `Select an active item for line ${index + 1}.`;
    }
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
      return `Quantity for line ${index + 1} must be a positive whole number.`;
    }
    if (!validMoney(line.unitPrice)) {
      return `Unit price for line ${index + 1} must be non-negative with no more than 2 decimal places.`;
    }
  }

  return null;
}
