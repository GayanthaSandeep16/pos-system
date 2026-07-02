import { roundCurrency } from '@/lib/inventory';

export const DISCOUNT_TYPES = ['AMOUNT', 'PERCENT'] as const;

export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const MAX_DISCOUNT_PERCENT = 100;

export function isDiscountType(value: unknown): value is DiscountType {
  return DISCOUNT_TYPES.includes(value as DiscountType);
}

export function resolveDiscountAmount(input: {
  discountType: DiscountType;
  discountValue: number;
  subtotal: number;
}) {
  const value = Number.isFinite(input.discountValue) ? Math.max(input.discountValue, 0) : 0;

  if (input.discountType === 'PERCENT') {
    const percent = Math.min(value, MAX_DISCOUNT_PERCENT);
    return roundCurrency(Math.max(input.subtotal, 0) * (percent / 100));
  }

  return roundCurrency(value);
}

export function formatDiscountPercentValue(value: number) {
  return Number(value.toFixed(2)).toString();
}

export function getDiscountLabel(input: { discountType: DiscountType; discountValue: number }) {
  if (input.discountType === 'PERCENT' && input.discountValue > 0) {
    return `Discount (${formatDiscountPercentValue(input.discountValue)}%)`;
  }

  return 'Discount';
}
