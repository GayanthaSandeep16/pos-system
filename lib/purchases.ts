import { roundCurrency } from '@/lib/inventory';

type DecimalLike = { toString(): string };

export const PURCHASE_STATUS_OPTIONS = ['DRAFT', 'RECEIVED', 'CANCELLED'] as const;

export type PurchaseLifecycleStatus = (typeof PURCHASE_STATUS_OPTIONS)[number];
export type Tone = 'stone' | 'emerald' | 'amber' | 'red' | 'blue';

const PURCHASE_STATUS_LABELS: Record<PurchaseLifecycleStatus, string> = {
  DRAFT: 'Awaiting receipt',
  RECEIVED: 'Received in full',
  CANCELLED: 'Cancelled'
};

const PURCHASE_TRANSITIONS: Record<PurchaseLifecycleStatus, PurchaseLifecycleStatus[]> = {
  DRAFT: ['RECEIVED', 'CANCELLED'],
  RECEIVED: [],
  CANCELLED: []
};

export function getPurchaseStatusLabel(status: PurchaseLifecycleStatus | string) {
  return PURCHASE_STATUS_LABELS[status as PurchaseLifecycleStatus] ?? String(status).replaceAll('_', ' ');
}

export function purchaseStatusTone(status: PurchaseLifecycleStatus | string): Tone {
  switch (status) {
    case 'RECEIVED':
      return 'emerald';
    case 'CANCELLED':
      return 'red';
    default:
      return 'stone';
  }
}

export function canTransitionPurchaseStatus(
  currentStatus: PurchaseLifecycleStatus,
  nextStatus: PurchaseLifecycleStatus
) {
  return PURCHASE_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

function serializeDecimal(value: DecimalLike | number | null | undefined) {
  if (value === null || value === undefined) {
    return '0';
  }

  if (typeof value === 'number') {
    return value.toString();
  }

  return value.toString();
}

function serializeDate(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

export function serializePurchase<
  T extends {
    totalAmount: DecimalLike;
    createdAt: Date;
    updatedAt: Date;
    receivedAt: Date | null;
    items: Array<{
      qty: DecimalLike | number;
      receivedBaseQty: DecimalLike | number;
      unitCost: DecimalLike;
      lineTotal: DecimalLike;
    }>;
  }
>(purchase: T) {
  return {
    ...purchase,
    totalAmount: serializeDecimal(purchase.totalAmount),
    createdAt: purchase.createdAt.toISOString(),
    updatedAt: purchase.updatedAt.toISOString(),
    receivedAt: serializeDate(purchase.receivedAt),
    items: purchase.items.map((item) => ({
      ...item,
      qty: Number(item.qty),
      receivedBaseQty: Number(item.receivedBaseQty),
      unitCost: serializeDecimal(item.unitCost),
      lineTotal: serializeDecimal(item.lineTotal)
    }))
  };
}

export { roundCurrency };
