import { NotificationType, WorkerJobStatus, WorkerJobType } from '@prisma/client';
import { prisma } from '../lib/prisma';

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
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);

  const existing = await prisma.notification.findFirst({
    where: {
      shopId,
      type,
      title,
      message,
      createdAt: {
        gte: dayStart
      }
    },
    select: { id: true }
  });

  if (!existing) {
    await prisma.notification.create({
      data: { shopId, type, title, message }
    });
  }
}

async function lowStockScan(jobId: string, shopId: string) {
  const settings = await prisma.shopSetting.findUnique({ where: { shopId } });
  if (!settings?.lowStockEnabled) {
    return;
  }

  const products = await prisma.product.findMany({
    where: {
      shopId,
      isActive: true,
      stockQty: { lte: settings.lowStockThreshold }
    },
    orderBy: { stockQty: 'asc' }
  });

  if (!products.length) {
    return;
  }

  await createNotificationOncePerDay({
    shopId,
    type: NotificationType.LOW_STOCK,
    title: 'Low stock alert',
    message: `${products.length} product(s) are at or below ${settings.lowStockThreshold} units.`
  });

  await prisma.activityLog.create({
    data: {
      shopId,
      action: 'LOW_STOCK_SCAN_COMPLETED',
      entityType: 'WorkerJob',
      entityId: jobId,
      description: `Worker found ${products.length} low-stock product(s).`
    }
  });
}

async function processJob() {
  const job = await prisma.workerJob.findFirst({
    where: { status: WorkerJobStatus.QUEUED, runAt: { lte: new Date() } },
    orderBy: { createdAt: 'asc' }
  });

  if (!job) {
    return false;
  }

  await prisma.workerJob.update({
    where: { id: job.id },
    data: { status: WorkerJobStatus.RUNNING, startedAt: new Date() }
  });

  try {
    if (!job.shopId) {
      throw new Error('Job is missing shopId');
    }

    if (job.type === WorkerJobType.LOW_STOCK_SCAN) {
      await lowStockScan(job.id, job.shopId);
    }

    await prisma.workerJob.update({
      where: { id: job.id },
      data: { status: WorkerJobStatus.COMPLETED, finishedAt: new Date() }
    });
  } catch (error) {
    await prisma.workerJob.update({
      where: { id: job.id },
      data: {
        status: WorkerJobStatus.FAILED,
        error: error instanceof Error ? error.message : 'Unknown worker error',
        finishedAt: new Date()
      }
    });
  }

  return true;
}

async function main() {
  const once = process.argv.includes('--once');
  if (once) {
    await processJob();
    await prisma.$disconnect();
    return;
  }

  for (;;) {
    const worked = await processJob();
    if (!worked) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
