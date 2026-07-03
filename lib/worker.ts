import { NotificationType, WorkerJobStatus, WorkerJobType } from '@prisma/client';
import { runCreditReminderScan } from '@/lib/credit-reminders';
import { prisma } from '@/lib/prisma';

const DEFAULT_STALE_JOB_MINUTES = 10;

function getStaleJobMinutes() {
  const raw = Number(process.env.WORKER_STALE_JOB_MINUTES ?? DEFAULT_STALE_JOB_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_STALE_JOB_MINUTES;
}

function startOfToday() {
  const value = new Date();
  value.setHours(0, 0, 0, 0);
  return value;
}

function startOfHour(date = new Date()) {
  const value = new Date(date);
  value.setMinutes(0, 0, 0);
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
      message,
      createdAt: {
        gte: startOfToday()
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

const OPERATIONAL_JOB_TYPES = [WorkerJobType.LOW_STOCK_SCAN, WorkerJobType.CREDIT_REMINDER_SCAN] as const;

export async function queueOperationalJobsForShop(shopId: string, userId?: string | null) {
  const now = new Date();
  const currentHour = startOfHour(now);

  const queuedOrRunning = await prisma.workerJob.findMany({
    where: {
      shopId,
      status: { in: [WorkerJobStatus.QUEUED, WorkerJobStatus.RUNNING] },
      type: { in: [...OPERATIONAL_JOB_TYPES] },
      runAt: { lte: now }
    },
    select: { type: true, createdAt: true, runAt: true }
  });

  let created = 0;
  let skipped = 0;

  for (const type of OPERATIONAL_JOB_TYPES) {
    const alreadyQueued = queuedOrRunning.some(
      (job) => job.type === type && (job.runAt >= currentHour || job.createdAt >= currentHour)
    );

    if (alreadyQueued) {
      skipped += 1;
      continue;
    }

    await prisma.workerJob.create({
      data: {
        shopId,
        type,
        createdById: userId ?? null,
        runAt: now
      }
    });
    created += 1;
  }

  return { created, skipped };
}

export async function recoverStaleRunningJobs() {
  const staleBefore = new Date(Date.now() - getStaleJobMinutes() * 60 * 1000);

  const staleJobs = await prisma.workerJob.findMany({
    where: {
      status: WorkerJobStatus.RUNNING,
      startedAt: { lte: staleBefore }
    },
    select: { id: true, error: true }
  });

  if (!staleJobs.length) {
    return 0;
  }

  await prisma.$transaction(
    staleJobs.map((job) =>
      prisma.workerJob.update({
        where: { id: job.id },
        data: {
          status: WorkerJobStatus.QUEUED,
          error: [job.error, `Recovered after stale RUNNING state at ${new Date().toISOString()}`].filter(Boolean).join(' | '),
          startedAt: null,
          finishedAt: null,
          runAt: new Date()
        }
      })
    )
  );

  return staleJobs.length;
}

export async function claimNextRunnableJob() {
  const job = await prisma.workerJob.findFirst({
    where: { status: WorkerJobStatus.QUEUED, runAt: { lte: new Date() } },
    orderBy: [{ runAt: 'asc' }, { createdAt: 'asc' }],
    select: { id: true }
  });

  if (!job) {
    return null;
  }

  const claim = await prisma.workerJob.updateMany({
    where: {
      id: job.id,
      status: WorkerJobStatus.QUEUED
    },
    data: {
      status: WorkerJobStatus.RUNNING,
      startedAt: new Date(),
      finishedAt: null,
      error: null
    }
  });

  if (claim.count !== 1) {
    return null;
  }

  return prisma.workerJob.findUnique({ where: { id: job.id } });
}

export async function processNextWorkerJob() {
  await recoverStaleRunningJobs();

  const job = await claimNextRunnableJob();
  if (!job) {
    return false;
  }

  try {
    if (!job.shopId) {
      throw new Error('Job is missing shopId');
    }

    if (job.type === WorkerJobType.LOW_STOCK_SCAN) {
      await lowStockScan(job.id, job.shopId);
    } else if (job.type === WorkerJobType.CREDIT_REMINDER_SCAN) {
      await runCreditReminderScan(job.id, job.shopId);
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

export async function processWorkerBatch(limit = 5) {
  let processed = 0;
  for (let index = 0; index < limit; index += 1) {
    const worked = await processNextWorkerJob();
    if (!worked) {
      break;
    }
    processed += 1;
  }
  return processed;
}
