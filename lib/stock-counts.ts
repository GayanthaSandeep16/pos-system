import { DocumentSequenceType, Prisma, type ShopRole } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { getNextDocumentNumber } from '@/lib/document-sequence';
import { normalizeText } from '@/lib/inventory';
import { prisma } from '@/lib/prisma';

type CreateStockCountInput = {
  shopId: string;
  createdByUserId: string;
  title?: string | null;
  notes?: string | null;
};

type SaveStockCountInput = {
  shopId: string;
  stockCountId: string;
  actorUserId: string;
  actorRole: ShopRole;
  notes?: string | null;
  items: Array<{
    id: string;
    actualQty: number | null;
    note?: string | null;
  }>;
};

export class StockCountError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'StockCountError';
    this.status = status;
  }
}

export const stockCountInclude = Prisma.validator<Prisma.StockCountInclude>()({
  items: {
    orderBy: { productNameSnapshot: 'asc' }
  },
  createdByUser: {
    select: {
      id: true,
      name: true,
      email: true
    }
  }
});

export type StockCountWithDetail = Prisma.StockCountGetPayload<{
  include: typeof stockCountInclude;
}>;

function canManageApproval(role: ShopRole) {
  return role === 'MANAGER' || role === 'ADMIN';
}

export function serializeStockCount(stockCount: StockCountWithDetail) {
  const countedItemCount = stockCount.items.filter((item) => item.actualQty !== null).length;

  return {
    id: stockCount.id,
    shopId: stockCount.shopId,
    createdByUserId: stockCount.createdByUserId,
    referenceNumber: stockCount.referenceNumber,
    title: stockCount.title,
    status: stockCount.status,
    notes: stockCount.notes,
    startedAt: stockCount.startedAt?.toISOString() ?? null,
    postedAt: stockCount.postedAt?.toISOString() ?? null,
    createdAt: stockCount.createdAt.toISOString(),
    updatedAt: stockCount.updatedAt.toISOString(),
    createdByUser: {
      id: stockCount.createdByUser.id,
      name: stockCount.createdByUser.name,
      email: stockCount.createdByUser.email
    },
    itemCount: stockCount.items.length,
    countedItemCount,
    items: stockCount.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      skuSnapshot: item.skuSnapshot,
      expectedQty: Number(item.expectedQty),
      actualQty: item.actualQty !== null ? Number(item.actualQty) : null,
      varianceQty: Number(item.varianceQty),
      note: item.note,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString()
    }))
  };
}

async function getStockCountForAction(tx: Prisma.TransactionClient, shopId: string, stockCountId: string) {
  const stockCount = await tx.stockCount.findFirst({
    where: { id: stockCountId, shopId },
    include: stockCountInclude
  });

  if (!stockCount) {
    throw new StockCountError('Stock count not found.', 404);
  }

  return stockCount;
}

export async function createStockCount(input: CreateStockCountInput): Promise<StockCountWithDetail> {
  return prisma.$transaction(async (tx) => {
    const [products, referenceNumber] = await Promise.all([
      tx.product.findMany({
        where: {
          shopId: input.shopId,
          isActive: true
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          sku: true,
          stockQty: true
        }
      }),
      getNextDocumentNumber(tx, {
        shopId: input.shopId,
        type: DocumentSequenceType.STOCK_COUNT,
        prefix: 'CNT'
      })
    ]);

    if (!products.length) {
      throw new StockCountError('Add at least one active product before starting a stock count.');
    }

    const stockCount = await tx.stockCount.create({
      data: {
        shopId: input.shopId,
        createdByUserId: input.createdByUserId,
        referenceNumber,
        title: normalizeText(input.title),
        status: 'DRAFT',
        notes: normalizeText(input.notes),
        items: {
          create: products.map((product) => ({
            productId: product.id,
            productNameSnapshot: product.name,
            skuSnapshot: product.sku,
            expectedQty: product.stockQty,
            actualQty: null,
            varianceQty: 0,
            note: null
          }))
        }
      },
      include: stockCountInclude
    });

    await logActivity({
      tx,
      shopId: input.shopId,
      userId: input.createdByUserId,
      action: 'STOCK_COUNT_CREATED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Created stock count ${stockCount.referenceNumber}.`,
      metadata: {
        title: stockCount.title,
        itemCount: stockCount.items.length
      }
    });

    return stockCount;
  });
}

export async function saveStockCountSheet(input: SaveStockCountInput): Promise<StockCountWithDetail> {
  return prisma.$transaction(async (tx) => {
    const stockCount = await getStockCountForAction(tx, input.shopId, input.stockCountId);

    if (!['DRAFT', 'IN_PROGRESS'].includes(stockCount.status)) {
      throw new StockCountError('Only draft or in-progress counts can be edited.');
    }

    if (stockCount.createdByUserId !== input.actorUserId && !canManageApproval(input.actorRole)) {
      throw new StockCountError('You do not have access to edit this stock count.', 403);
    }

    const itemMap = new Map(stockCount.items.map((item) => [item.id, item]));

    for (const item of input.items) {
      const existing = itemMap.get(item.id);
      if (!existing) {
        throw new StockCountError('One or more stock count lines were not found.');
      }

      await tx.stockCountItem.update({
        where: { id: item.id },
        data: {
          actualQty: item.actualQty,
          varianceQty: item.actualQty === null ? 0 : item.actualQty - Number(existing.expectedQty),
          note: normalizeText(item.note)
        }
      });
    }

    const pendingItems = new Map(input.items.map((item) => [item.id, item]));

    const nextCountedLines = stockCount.items.reduce((count, item) => {
      const pending = pendingItems.get(item.id);
      const actualQty = pending ? pending.actualQty : item.actualQty;
      return count + (actualQty !== null ? 1 : 0);
    }, 0);

    const updated = await tx.stockCount.update({
      where: { id: stockCount.id },
      data: {
        status: nextCountedLines > 0 && stockCount.status === 'DRAFT' ? 'IN_PROGRESS' : stockCount.status,
        startedAt: nextCountedLines > 0 && !stockCount.startedAt ? new Date() : stockCount.startedAt,
        notes: input.notes !== undefined ? normalizeText(input.notes) : stockCount.notes
      },
      include: stockCountInclude
    });

    await logActivity({
      tx,
      shopId: input.shopId,
      userId: input.actorUserId,
      action: 'STOCK_COUNT_SAVED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Saved count sheet for ${stockCount.referenceNumber}.`,
      metadata: {
        countedLines: nextCountedLines
      }
    });

    return updated;
  });
}

export async function transitionStockCount({
  shopId,
  stockCountId,
  actorUserId,
  actorRole,
  action
}: {
  shopId: string;
  stockCountId: string;
  actorUserId: string;
  actorRole: ShopRole;
  action: 'POST' | 'CANCEL';
}): Promise<StockCountWithDetail> {
  return prisma.$transaction(async (tx) => {
    const stockCount = await getStockCountForAction(tx, shopId, stockCountId);

    if (action === 'POST') {
      if (!canManageApproval(actorRole)) {
        throw new StockCountError('Only managers or admins can post variances.', 403);
      }

      if (!['DRAFT', 'IN_PROGRESS'].includes(stockCount.status) || stockCount.postedAt) {
        throw new StockCountError('Only draft or in-progress, unposted stock counts can be posted.');
      }

      const productMap = new Map(
        (
          await tx.product.findMany({
            where: {
              shopId,
              id: { in: stockCount.items.map((item) => item.productId) }
            }
          })
        ).map((product) => [product.id, product])
      );

      for (const item of stockCount.items) {
        if (item.actualQty === null) {
          throw new StockCountError('Cannot post a stock count with missing actual quantities.');
        }

        const product = productMap.get(item.productId);
        if (!product) {
          throw new StockCountError(`Product ${item.productNameSnapshot} is missing.`);
        }

        const qtyChange = Number(item.actualQty) - Number(product.stockQty);
        if (qtyChange !== 0) {
          await tx.product.update({
            where: { id: product.id },
            data: {
              stockQty: item.actualQty
            }
          });

          await tx.inventoryMovement.create({
            data: {
              shopId,
              productId: product.id,
              type: 'STOCK_COUNT_POSTED',
              qtyChange,
              referenceId: stockCount.id,
              userId: actorUserId,
              notes: `Stock count ${stockCount.referenceNumber}`
            }
          });
        }
      }

      const updated = await tx.stockCount.update({
        where: { id: stockCount.id },
        data: {
          status: 'POSTED',
          postedAt: new Date()
        },
        include: stockCountInclude
      });

      await logActivity({
        tx,
        shopId,
        userId: actorUserId,
        action: 'STOCK_COUNT_POSTED',
        entityType: 'StockCount',
        entityId: stockCount.id,
        description: `Posted stock count ${stockCount.referenceNumber} variances.`,
        metadata: {
          varianceLines: stockCount.items.filter((item) => Number(item.varianceQty) !== 0).length
        }
      });

      return updated;
    }

    // CANCEL
    if (stockCount.status === 'POSTED' || stockCount.status === 'CANCELLED') {
      throw new StockCountError('This stock count can no longer be cancelled.');
    }

    if (!canManageApproval(actorRole) && stockCount.createdByUserId !== actorUserId) {
      throw new StockCountError('You do not have access to cancel this stock count.', 403);
    }

    const updated = await tx.stockCount.update({
      where: { id: stockCount.id },
      data: {
        status: 'CANCELLED'
      },
      include: stockCountInclude
    });

    await logActivity({
      tx,
      shopId,
      userId: actorUserId,
      action: 'STOCK_COUNT_CANCELLED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Cancelled stock count ${stockCount.referenceNumber}.`
    });

    return updated;
  });
}
