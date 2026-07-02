import { NotificationType } from '@prisma/client';
import { prisma } from '@/lib/prisma';

const ensuredToday = new Map<string, string>();

function startOfToday() {
  const value = new Date();
  value.setHours(0, 0, 0, 0);
  return value;
}

async function createNotificationOncePerDay({
  shopId,
  type,
  title,
  message
}: {
  shopId: string;
  type: NotificationType;
  title: string;
  message: string;
}) {
  const existing = await prisma.notification.findFirst({
    where: {
      shopId,
      type,
      title,
      createdAt: {
        gte: startOfToday()
      }
    },
    select: { id: true }
  });

  if (existing) {
    await prisma.notification.update({
      where: { id: existing.id },
      data: { message }
    });
    return;
  }

  await prisma.notification.create({
    data: {
      shopId,
      type,
      title,
      message
    }
  });
}

export async function ensureOperationalNotifications(shopId: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (ensuredToday.get(shopId) === today) {
    return;
  }
  ensuredToday.set(shopId, today);

  const settings = await prisma.shopSetting.findUnique({
    where: { shopId },
    select: {
      lowStockEnabled: true,
      lowStockThreshold: true,
      currencySymbol: true
    }
  });

  if (!settings?.lowStockEnabled) {
    return;
  }

  const lowStockProducts = await prisma.product.findMany({
    where: {
      shopId,
      isActive: true,
      stockQty: { lte: settings.lowStockThreshold }
    },
    orderBy: [{ stockQty: 'asc' }, { name: 'asc' }],
    take: 5,
    select: {
      id: true,
      name: true,
      stockQty: true
    }
  });

  for (const product of lowStockProducts) {
    await createNotificationOncePerDay({
      shopId,
      type: NotificationType.LOW_STOCK,
      title: `Low stock: ${product.name}`,
      message: `${product.name} is down to ${product.stockQty} unit(s). Review inventory and replenish before it blocks checkout.`
    });
  }
}

export function getNotificationHref(type: NotificationType | string) {
  switch (type) {
    case 'LOW_STOCK':
      return '/inventory';
    default:
      return '/activity';
  }
}
