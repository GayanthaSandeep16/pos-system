import {
  canTransitionPurchaseStatus,
  getPurchaseStatusLabel,
  purchaseStatusTone
} from '@/lib/purchases';

describe('purchases', () => {
  it('allows only the declared transitions', () => {
    expect(canTransitionPurchaseStatus('DRAFT', 'RECEIVED')).toBe(true);
    expect(canTransitionPurchaseStatus('DRAFT', 'CANCELLED')).toBe(true);
    expect(canTransitionPurchaseStatus('RECEIVED', 'CANCELLED')).toBe(false);
    expect(canTransitionPurchaseStatus('CANCELLED', 'DRAFT')).toBe(false);
  });

  it('returns readable labels and tones', () => {
    expect(getPurchaseStatusLabel('RECEIVED')).toBe('Received in full');
    expect(getPurchaseStatusLabel('DRAFT')).toBe('Awaiting receipt');
    expect(purchaseStatusTone('RECEIVED')).toBe('emerald');
    expect(purchaseStatusTone('CANCELLED')).toBe('red');
    expect(purchaseStatusTone('DRAFT')).toBe('stone');
  });
});
