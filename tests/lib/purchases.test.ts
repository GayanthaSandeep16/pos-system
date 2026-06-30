import {
  canTransitionPurchaseStatus,
  derivePurchaseReceiptStatus,
  getPurchaseRemainingQty,
  getPurchaseStatusLabel,
  purchaseStatusTone
} from '@/lib/purchases';

describe('purchases', () => {
  it('derives receipt status from received quantities', () => {
    expect(
      derivePurchaseReceiptStatus([
        { qty: 10, receivedBaseQty: 0 },
        { qty: 5, receivedBaseQty: 0 }
      ])
    ).toBeNull();

    expect(
      derivePurchaseReceiptStatus([
        { qty: 10, receivedBaseQty: 4 },
        { qty: 5, receivedBaseQty: 0 }
      ])
    ).toBe('PARTIALLY_RECEIVED');

    expect(
      derivePurchaseReceiptStatus([
        { qty: 10, receivedBaseQty: 10 },
        { qty: 5, receivedBaseQty: 5 }
      ])
    ).toBe('FULLY_RECEIVED');
  });

  it('computes remaining quantity from received quantity', () => {
    expect(
      getPurchaseRemainingQty({ qty: 12, receivedBaseQty: 9 })
    ).toBe(3);
  });

  it('allows only the declared manual transitions', () => {
    expect(canTransitionPurchaseStatus('DRAFT', 'SENT')).toBe(true);
    expect(canTransitionPurchaseStatus('SENT', 'DRAFT')).toBe(true);
    expect(canTransitionPurchaseStatus('PARTIALLY_RECEIVED', 'CLOSED')).toBe(true);
    expect(canTransitionPurchaseStatus('FULLY_RECEIVED', 'CLOSED')).toBe(true);
    expect(canTransitionPurchaseStatus('SENT', 'CLOSED')).toBe(false);
    expect(canTransitionPurchaseStatus('CANCELLED', 'DRAFT')).toBe(false);
  });

  it('returns readable labels and tones', () => {
    expect(getPurchaseStatusLabel('FULLY_RECEIVED')).toBe('Received in full');
    expect(purchaseStatusTone('PARTIALLY_RECEIVED')).toBe('blue');
  });
});
