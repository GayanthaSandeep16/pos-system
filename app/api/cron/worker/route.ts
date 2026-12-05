import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { processWorkerBatch, queueOperationalJobsForShop, recoverStaleRunningJobs } from '@/lib/worker';

function secretsMatch(provided: string, expected: string) {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer);
}

function isAuthorized(request: Request) {
  // Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}` automatically when CRON_SECRET is set.
  const secret = process.env.WORKER_CRON_SECRET || process.env.CRON_SECRET;
  if (!secret) {
    return false;
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ') && secretsMatch(authHeader.slice('Bearer '.length), secret)) {
    return true;
  }

  const headerSecret = request.headers.get('x-worker-cron-secret');
  return headerSecret !== null && secretsMatch(headerSecret, secret);
}

async function runCronWorker(request: Request) {
  try {
    if (!isAuthorized(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const shops = await prisma.shop.findMany({
      select: { id: true }
    });

    let queued = 0;
    for (const shop of shops) {
      const result = await queueOperationalJobsForShop(shop.id, null);
      queued += result.created;
    }

    const recovered = await recoverStaleRunningJobs();
    const processed = await processWorkerBatch(10);

    return NextResponse.json({
      ok: true,
      queued,
      recovered,
      processed,
      shops: shops.length,
      at: new Date().toISOString()
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Unknown cron worker error'
      },
      { status: 500 }
    );
  }
}

// Vercel Cron invokes scheduled routes with GET; keep POST for manual/external triggers.
export async function GET(request: Request) {
  return runCronWorker(request);
}

export async function POST(request: Request) {
  return runCronWorker(request);
}
