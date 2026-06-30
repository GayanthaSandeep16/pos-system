import { Prisma, PrismaClient } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { normalizeText, roundCurrency } from '@/lib/inventory';
import {
  canTransitionPurchaseStatus,
  derivePurchaseReceiptStatus,
  getPurchaseRemainingQty,
  type ManualPurchaseStatus
} from '@/lib/purchases';

type DbClient = PrismaClient | Prisma.TransactionClient;

export class PurchaseOperationError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'PurchaseOperationError';
    this.status = status;
  }
}

export const purchaseDetailInclude = {
  supplier: true,
  items: {
    orderBy: [{ productName: 'asc' }]
  },
  receipts: {
    include: {
      receivedByUser: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true
            }
          }
        },
        orderBy: [{ createdAt: 'asc' }]
      }
    },
    orderBy: [{ receivedAt: 'desc' }, { createdAt: 'desc' }]
  }
} satisfies Prisma.PurchaseOrderInclude;

type PurchaseDetail = Prisma.PurchaseOrderGetPayload<{
  include: typeof purchaseDetailInclude;
}>;

export async function getPurchaseDetailOrThrow(db: DbClient, purchaseId: string, shopId: string) {
  const purchase = await db.purchaseOrder.findFirst({
    where: { id: purchaseId, shopId },
    include: purchaseDetailInclude
  });

  if (!purchase) {
    throw new PurchaseOperationError('Purchase not found.', 404);
  }

  return purchase;
}

export async function updatePurchaseStatus({
  tx,
  purchase,
  shopId,
  userId,
  nextStatus,
  notes
}: {
  tx: Prisma.TransactionClient;
  purchase: PurchaseDetail;
  shopId: string;
  userId: string;
  nextStatus: ManualPurchaseStatus;
  notes?: string | null;
}) {
  if (purchase.status === 'CANCELLED' || purchase.status === 'CLOSED') {
    throw new PurchaseOperationError('This purchase is already in a final state.');
  }

  if (!canTransitionPurchaseStatus(purchase.status, nextStatus)) {
    throw new PurchaseOperationError(
      `Cannot move a ${purchase.status.replaceAll('_', ' ').toLowerCase()} purchase to ${nextStatus.replaceAll('_', ' ').toLowerCase()}.`
    );
  }

  const updatedPurchase = await tx.purchaseOrder.update({
    where: { id: purchase.id },
    data: {
      status: nextStatus,
      notes: notes === undefined ? purchase.notes : normalizeText(notes)
    }
  });

  await logActivity({
    tx,
    shopId,
    userId,
    action: `PURCHASE_${nextStatus}`,
    entityType: 'PurchaseOrder',
    entityId: purchase.id,
    description: `Marked purchase ${purchase.purchaseNumber} as ${nextStatus.replaceAll('_', ' ').toLowerCase()}.`
  });

  return updatedPurchase;
}

export async function receivePurchaseOrder({
  tx,
  purchase,
  shopId,
  userId,
  receivedAt,
  notes,
  items
}: {
  tx: Prisma.TransactionClient;
  purchase: PurchaseDetail;
  shopId: string;
  userId: string;
  receivedAt: Date;
  notes?: string | null;
  items: Array<{
    purchaseItemId: string;
    qtyReceived: number;
  }>;
}) {
  if (purchase.status === 'CANCELLED' || purchase.status === 'CLOSED') {
    throw new PurchaseOperationError('Finalized purchases cannot receive stock.');
  }

  const purchaseItemMap = new Map(purchase.items.map((item) => [item.id, item]));
  const productIds = [...new Set(purchase.items.map((item) => item.productId))];
  const products = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, cost: true, stockQty: true }
  });
  const productMap = new Map(products.map((product) => [product.id, product]));

  const normalizedReceiptItems = items.map((entry) => {
    const purchaseItem = purchaseItemMap.get(entry.purchaseItemId);
    if (!purchaseItem) {
      throw new PurchaseOperationError('One or more received items no longer match this purchase.', 404);
    }

    const remaining = getPurchaseRemainingQty({
      qty: Number(purchaseItem.qty),
      receivedBaseQty: Number(purchaseItem.receivedBaseQty)
    });
    if (entry.qtyReceived > remaining) {
      throw new PurchaseOperationError(
        `Cannot receive more than the remaining quantity for ${purchaseItem.productName}.`
      );
    }

    return { ...entry, purchaseItem };
  });

  if (!normalizedReceiptItems.length) {
    throw new PurchaseOperationError('Add at least one item to receive.');
  }

  const receipt = await tx.purchaseReceipt.create({
    data: {
      shopId,
      purchaseId: purchase.id,
      receivedByUserId: userId,
      receivedAt,
      notes: normalizeText(notes),
      items: {
        create: normalizedReceiptItems.map((item) => ({
          purchaseItemId: item.purchaseItem.id,
          productId: item.purchaseItem.productId,
          qtyReceived: item.qtyReceived
        }))
      }
    }
  });

  const nextItemState = new Map(
    purchase.items.map((item) => [
      item.id,
      {
        ...item,
        qty: Number(item.qty),
        receivedBaseQty: Number(item.receivedBaseQty)
      }
    ])
  );

  for (const item of normalizedReceiptItems) {
    const product = productMap.get(item.purchaseItem.productId);
    if (!product) {
      throw new PurchaseOperationError('One or more products on this purchase no longer exist.', 404);
    }

    const unitCost = roundCurrency(Number(item.purchaseItem.unitCost.toString()));
    const currentQty = Number(product.stockQty);
    const totalQty = currentQty + item.qtyReceived;
    const wacCost = totalQty > 0
      ? roundCurrency((currentQty * Number(product.cost) + item.qtyReceived * unitCost) / totalQty)
      : unitCost;

    if (Number(product.cost.toString()) !== wacCost) {
      await tx.productCostHistory.create({
        data: {
          productId: item.purchaseItem.productId,
          previousCost: product.cost,
          newCost: wacCost,
          effectiveDate: receivedAt,
          changedByUserId: userId,
          note: `WAC update — Purchase ${purchase.purchaseNumber}`
        }
      });
    }

    await tx.purchaseItem.update({
      where: { id: item.purchaseItem.id },
      data: {
        receivedBaseQty: {
          increment: item.qtyReceived
        }
      }
    });

    await tx.product.update({
      where: { id: item.purchaseItem.productId },
      data: {
        stockQty: {
          increment: item.qtyReceived
        },
        cost: wacCost
      }
    });

    await tx.inventoryMovement.create({
      data: {
        shopId,
        productId: item.purchaseItem.productId,
        type: 'PURCHASE_RECEIVED',
        qtyChange: item.qtyReceived,
        referenceId: purchase.id,
        userId,
        notes: `Purchase ${purchase.purchaseNumber} receipt (qty ${item.qtyReceived})`
      }
    });

    const current = nextItemState.get(item.purchaseItem.id);
    if (current) {
      current.receivedBaseQty += item.qtyReceived;
    }
  }

  const nextStatus =
    derivePurchaseReceiptStatus([...nextItemState.values()]) ?? purchase.status;

  await tx.purchaseOrder.update({
    where: { id: purchase.id },
    data: {
      status: nextStatus,
      receivedAt
    }
  });

  await logActivity({
    tx,
    shopId,
    userId,
    action: nextStatus === 'FULLY_RECEIVED' ? 'PURCHASE_FULLY_RECEIVED' : 'PURCHASE_PARTIALLY_RECEIVED',
    entityType: 'PurchaseOrder',
    entityId: purchase.id,
    description:
      nextStatus === 'FULLY_RECEIVED'
        ? `Fully received purchase ${purchase.purchaseNumber}.`
        : `Recorded a partial delivery for purchase ${purchase.purchaseNumber}.`,
    metadata: {
      receiptId: receipt.id,
      receivedLineCount: normalizedReceiptItems.length,
      receivedQty: normalizedReceiptItems.reduce((sum, item) => sum + item.qtyReceived, 0)
    }
  });

  return receipt;
}
