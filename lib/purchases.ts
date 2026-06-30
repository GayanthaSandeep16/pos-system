import { roundCurrency } from '@/lib/inventory';

type DecimalLike = { toString(): string };

export const PURCHASE_STATUS_OPTIONS = [
  'DRAFT',
  'SENT',
  'PARTIALLY_RECEIVED',
  'FULLY_RECEIVED',
  'CANCELLED',
  'CLOSED'
] as const;

export const CREATE_PURCHASE_STATUS_OPTIONS = ['DRAFT', 'SENT', 'FULLY_RECEIVED'] as const;
export const MANUAL_PURCHASE_STATUS_OPTIONS = ['DRAFT', 'SENT', 'CANCELLED', 'CLOSED'] as const;

export type PurchaseLifecycleStatus = (typeof PURCHASE_STATUS_OPTIONS)[number];
export type CreatePurchaseStatus = (typeof CREATE_PURCHASE_STATUS_OPTIONS)[number];
export type ManualPurchaseStatus = (typeof MANUAL_PURCHASE_STATUS_OPTIONS)[number];
export type Tone = 'stone' | 'emerald' | 'amber' | 'red' | 'blue';

const PURCHASE_STATUS_LABELS: Record<PurchaseLifecycleStatus, string> = {
  DRAFT: 'Awaiting send',
  SENT: 'Order sent',
  PARTIALLY_RECEIVED: 'Partially received',
  FULLY_RECEIVED: 'Received in full',
  CANCELLED: 'Cancelled',
  CLOSED: 'Closed'
};

const MANUAL_PURCHASE_TRANSITIONS: Record<PurchaseLifecycleStatus, ManualPurchaseStatus[]> = {
  DRAFT: ['SENT', 'CANCELLED'],
  SENT: ['DRAFT', 'CANCELLED'],
  PARTIALLY_RECEIVED: ['CLOSED'],
  FULLY_RECEIVED: ['CLOSED'],
  CANCELLED: [],
  CLOSED: []
};

export function getPurchaseStatusLabel(status: PurchaseLifecycleStatus | string) {
  return PURCHASE_STATUS_LABELS[status as PurchaseLifecycleStatus] ?? String(status).replaceAll('_', ' ');
}

export function purchaseStatusTone(status: PurchaseLifecycleStatus | string): Tone {
  switch (status) {
    case 'FULLY_RECEIVED':
    case 'CLOSED':
      return 'emerald';
    case 'PARTIALLY_RECEIVED':
      return 'blue';
    case 'CANCELLED':
      return 'red';
    case 'SENT':
      return 'amber';
    default:
      return 'stone';
  }
}

export function getPurchaseReceivedQty(item: { receivedBaseQty: number }) {
  return Math.max(item.receivedBaseQty, 0);
}

export function getPurchaseRemainingQty(item: { qty: number; receivedBaseQty: number }) {
  return Math.max(item.qty - getPurchaseReceivedQty(item), 0);
}

export function derivePurchaseReceiptStatus(
  items: Array<{ qty: number; receivedBaseQty: number }>
): Extract<PurchaseLifecycleStatus, 'PARTIALLY_RECEIVED' | 'FULLY_RECEIVED'> | null {
  const totalOrdered = items.reduce((sum, item) => sum + item.qty, 0);
  const totalReceived = items.reduce((sum, item) => sum + getPurchaseReceivedQty(item), 0);

  if (totalReceived <= 0 || totalOrdered <= 0) {
    return null;
  }

  return totalReceived >= totalOrdered ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED';
}

export function canTransitionPurchaseStatus(
  currentStatus: PurchaseLifecycleStatus,
  nextStatus: ManualPurchaseStatus
) {
  return MANUAL_PURCHASE_TRANSITIONS[currentStatus].includes(nextStatus);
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

export function serializePurchaseReceiptItem<
  T extends {
    createdAt: Date;
  }
>(item: T) {
  return {
    ...item,
    createdAt: item.createdAt.toISOString()
  };
}

export function serializePurchaseReceipt<
  T extends {
    receivedAt: Date;
    createdAt: Date;
    items?: Array<{
      createdAt: Date;
    }>;
  }
>(receipt: T) {
  return {
    ...receipt,
    receivedAt: receipt.receivedAt.toISOString(),
    createdAt: receipt.createdAt.toISOString(),
    items: receipt.items?.map(serializePurchaseReceiptItem)
  };
}

export function serializePurchase<
  T extends {
    totalAmount: DecimalLike;
    createdAt: Date;
    updatedAt: Date;
    receivedAt: Date | null;
    items: Array<{
      unitCost: DecimalLike;
      lineTotal: DecimalLike;
    }>;
    receipts?: Array<{
      receivedAt: Date;
      createdAt: Date;
      items?: Array<{
        createdAt: Date;
      }>;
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
      unitCost: serializeDecimal(item.unitCost),
      lineTotal: serializeDecimal(item.lineTotal)
    })),
    receipts: purchase.receipts?.map(serializePurchaseReceipt)
  };
}

export { roundCurrency };
