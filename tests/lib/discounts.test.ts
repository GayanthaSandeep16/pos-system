import { describe, expect, it } from 'vitest';
import {
  getDiscountLabel,
  isDiscountType,
  resolveDiscountAmount
} from '@/lib/discounts';

describe('discounts', () => {
  it('returns fixed amounts unchanged', () => {
    expect(
      resolveDiscountAmount({ discountType: 'AMOUNT', discountValue: 25.5, subtotal: 100 })
    ).toBe(25.5);
  });

  it('computes percentage discounts from the subtotal', () => {
    expect(
      resolveDiscountAmount({ discountType: 'PERCENT', discountValue: 10, subtotal: 250.25 })
    ).toBe(25.03);
  });

  it('caps percentage discounts at 100%', () => {
    expect(
      resolveDiscountAmount({ discountType: 'PERCENT', discountValue: 150, subtotal: 80 })
    ).toBe(80);
  });

  it('treats negative and non-finite values as zero', () => {
    expect(
      resolveDiscountAmount({ discountType: 'AMOUNT', discountValue: -5, subtotal: 100 })
    ).toBe(0);
    expect(
      resolveDiscountAmount({ discountType: 'PERCENT', discountValue: Number.NaN, subtotal: 100 })
    ).toBe(0);
  });

  it('identifies valid discount types', () => {
    expect(isDiscountType('AMOUNT')).toBe(true);
    expect(isDiscountType('PERCENT')).toBe(true);
    expect(isDiscountType('OTHER')).toBe(false);
    expect(isDiscountType(undefined)).toBe(false);
  });

  it('labels percentage discounts with the entered rate', () => {
    expect(getDiscountLabel({ discountType: 'PERCENT', discountValue: 12.5 })).toBe(
      'Discount (12.5%)'
    );
    expect(getDiscountLabel({ discountType: 'AMOUNT', discountValue: 20 })).toBe('Discount');
    expect(getDiscountLabel({ discountType: 'PERCENT', discountValue: 0 })).toBe('Discount');
  });
});
