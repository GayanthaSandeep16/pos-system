import { Prisma, PrismaClient } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { normalizeText, roundCurrency } from '@/lib/inventory';
import {
  canTransitionPurchaseStatus,
  type PurchaseLifecycleStatus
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
  nextStatus: PurchaseLifecycleStatus;
  notes?: string | null;
}) {
  if (purchase.status === 'CANCELLED' || purchase.status === 'RECEIVED') {
    throw new PurchaseOperationError('This purchase is already in a final state.');
  }

  if (!canTransitionPurchaseStatus(purchase.status as PurchaseLifecycleStatus, nextStatus)) {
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
  notes
}: {
  tx: Prisma.TransactionClient;
  purchase: PurchaseDetail;
  shopId: string;
  userId: string;
  notes?: string | null;
}) {
  if (purchase.status === 'CANCELLED' || purchase.status === 'RECEIVED') {
    throw new PurchaseOperationError('Finalized purchases cannot receive stock.');
  }

  const productIds = [...new Set(purchase.items.map((item) => item.productId))];
  const products = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, cost: true, stockQty: true }
  });
  const productMap = new Map(products.map((product) => [product.id, product]));

  const receivedAt = new Date();

  for (const item of purchase.items) {
    const product = productMap.get(item.productId);
    if (!product) {
      throw new PurchaseOperationError('One or more products on this purchase no longer exist.', 404);
    }

    const qtyReceived = Number(item.qty);
    const unitCost = roundCurrency(Number(item.unitCost.toString()));
    const currentQty = Number(product.stockQty);
    const totalQty = currentQty + qtyReceived;
    const wacCost = totalQty > 0
      ? roundCurrency((currentQty * Number(product.cost) + qtyReceived * unitCost) / totalQty)
      : unitCost;

    if (Number(product.cost.toString()) !== wacCost) {
      await tx.productCostHistory.create({
        data: {
          productId: item.productId,
          previousCost: product.cost,
          newCost: wacCost,
          effectiveDate: receivedAt,
          changedByUserId: userId,
          note: `WAC update — Purchase ${purchase.purchaseNumber}`
        }
      });
    }

    await tx.purchaseItem.update({
      where: { id: item.id },
      data: { receivedBaseQty: qtyReceived }
    });

    await tx.product.update({
      where: { id: item.productId },
      data: {
        stockQty: { increment: qtyReceived },
        cost: wacCost
      }
    });

    await tx.inventoryMovement.create({
      data: {
        shopId,
        productId: item.productId,
        type: 'PURCHASE_RECEIVED',
        qtyChange: qtyReceived,
        referenceId: purchase.id,
        userId,
        notes: `Purchase ${purchase.purchaseNumber} received (qty ${qtyReceived})`
      }
    });
  }

  await tx.purchaseOrder.update({
    where: { id: purchase.id },
    data: {
      status: 'RECEIVED',
      receivedAt,
      notes: notes !== undefined ? normalizeText(notes) : purchase.notes
    }
  });

  await logActivity({
    tx,
    shopId,
    userId,
    action: 'PURCHASE_RECEIVED',
    entityType: 'PurchaseOrder',
    entityId: purchase.id,
    description: `Received purchase ${purchase.purchaseNumber} in full.`,
    metadata: {
      receivedLineCount: purchase.items.length,
      receivedQty: purchase.items.reduce((sum, item) => sum + Number(item.qty), 0)
    }
  });
}
