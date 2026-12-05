import { prisma } from '../lib/prisma';
import { processNextWorkerJob } from '../lib/worker';

async function main() {
  const once = process.argv.includes('--once');
  if (once) {
    await processNextWorkerJob();
    await prisma.$disconnect();
    return;
  }

  for (;;) {
    const worked = await processNextWorkerJob();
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
