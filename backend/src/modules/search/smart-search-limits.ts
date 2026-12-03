/** Parser limits. Persisted field limits mirror backend Prisma schema and validators. */
export const SMART_SEARCH_LIMITS = {
  inputLength: 512,
  commands: 12,
  companyValues: 10,
  barcodeLength: 100,
  studentNumberLength: 50,
  saleNumberLength: 40,
  sellerUsernameLength: 80,
  studentNameLength: 200,
  decimalIntegerDigits: 10,
  decimalPlaces: 2,
} as const;

export const SMART_SEARCH_DEFAULTS = {
  companyScope: 'all' as const,
  saleStatus: 'all' as const,
  approximateAmountTolerance: '50.00',
  dateTimezone: 'Asia/Colombo' as const,
};
