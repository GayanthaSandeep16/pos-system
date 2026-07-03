import { CustomerCreditStatus, NotificationType } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { getCustomerDisplayName } from '@/lib/customers';
import { isMailConfigured, sendCreditOverdueReminderEmail } from '@/lib/email';
import { prisma } from '@/lib/prisma';

const DEFAULT_GRACE_DAYS = 0;
const DEFAULT_REPEAT_DAYS = 7;
const DEFAULT_MAX_PER_RUN = 25;

const DAY_MS = 24 * 60 * 60 * 1000;

export type CreditReminderConfig = {
  enabled: boolean;
  graceDays: number;
  repeatDays: number;
  maxPerRun: number;
};

export class CreditReminderError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'CreditReminderError';
    this.status = status;
  }
}

function parseNonNegativeInt(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export function getCreditReminderConfig(env: NodeJS.ProcessEnv = process.env): CreditReminderConfig {
  const enabled = (env.CREDIT_REMINDER_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
  const maxPerRun = parseNonNegativeInt(env.CREDIT_REMINDER_MAX_PER_RUN, DEFAULT_MAX_PER_RUN);

  return {
    enabled,
    graceDays: parseNonNegativeInt(env.CREDIT_REMINDER_GRACE_DAYS, DEFAULT_GRACE_DAYS),
    repeatDays: parseNonNegativeInt(env.CREDIT_REMINDER_REPEAT_DAYS, DEFAULT_REPEAT_DAYS),
    maxPerRun: maxPerRun > 0 ? maxPerRun : DEFAULT_MAX_PER_RUN
  };
}

export function isLedgerReminderDue(
  ledger: { dueDate: Date; lastReminderSentAt: Date | null },
  config: Pick<CreditReminderConfig, 'graceDays' | 'repeatDays'>,
  now = new Date()
) {
  const overdueSince = new Date(ledger.dueDate.getTime() + config.graceDays * DAY_MS);
  if (overdueSince > now) {
    return false;
  }

  if (!ledger.lastReminderSentAt) {
    return true;
  }

  return now.getTime() - ledger.lastReminderSentAt.getTime() >= config.repeatDays * DAY_MS;
}

function overdueLedgerWhere(now: Date) {
  return {
    balance: { gt: 0 },
    dueDate: { lt: now },
    status: { notIn: [CustomerCreditStatus.VOIDED, CustomerCreditStatus.PAID] }
  };
}

export async function sendCustomerCreditReminder({
  shopId,
  customerId,
  trigger,
  userId
}: {
  shopId: string;
  customerId: string;
  trigger: 'MANUAL' | 'AUTOMATED';
  userId?: string | null;
}) {
  if (!isMailConfigured()) {
    throw new CreditReminderError('SMTP is not configured, so reminder emails cannot be sent.', 503);
  }

  const now = new Date();
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, shopId },
    include: {
      shop: { select: { name: true, email: true } },
      creditLedgers: {
        where: overdueLedgerWhere(now),
        orderBy: { dueDate: 'asc' },
        include: { sale: { select: { saleNumber: true } } }
      }
    }
  });

  if (!customer) {
    throw new CreditReminderError('Customer not found.', 404);
  }

  const email = customer.email?.trim();
  if (!email) {
    throw new CreditReminderError('Customer has no email address on file.');
  }

  if (!customer.creditLedgers.length) {
    throw new CreditReminderError('Customer has no overdue receivables.');
  }

  const settings = await prisma.shopSetting.findUnique({
    where: { shopId },
    select: { currencySymbol: true }
  });

  const customerName = getCustomerDisplayName(customer);
  const entries = customer.creditLedgers.map((ledger) => ({
    saleNumber: ledger.sale?.saleNumber ?? 'Credit sale',
    dueDate: ledger.dueDate,
    daysOverdue: Math.max(1, Math.floor((now.getTime() - ledger.dueDate.getTime()) / DAY_MS)),
    balance: Number(ledger.balance)
  }));
  const totalDue = entries.reduce((sum, entry) => sum + entry.balance, 0);

  await sendCreditOverdueReminderEmail({
    to: { email, name: customerName },
    shopName: customer.shop.name,
    shopEmail: customer.shop.email,
    currencySymbol: settings?.currencySymbol ?? '₱',
    entries
  });

  const ledgerIds = customer.creditLedgers.map((ledger) => ledger.id);

  await prisma.$transaction(async (tx) => {
    await tx.customerCreditLedger.updateMany({
      where: { id: { in: ledgerIds } },
      data: {
        lastReminderSentAt: now,
        reminderCount: { increment: 1 },
        status: CustomerCreditStatus.OVERDUE
      }
    });

    await logActivity({
      tx,
      shopId,
      userId: userId ?? null,
      action: trigger === 'MANUAL' ? 'CREDIT_REMINDER_SENT_MANUAL' : 'CREDIT_REMINDER_SENT_AUTOMATED',
      entityType: 'Customer',
      entityId: customer.id,
      description: `Sent overdue credit reminder to ${customerName} (${email}) covering ${entries.length} receivable(s).`,
      metadata: {
        trigger,
        ledgerIds,
        totalDue
      }
    });
  });

  return {
    customerId: customer.id,
    customerName,
    email,
    entryCount: entries.length,
    totalDue
  };
}

export async function runCreditReminderScan(jobId: string, shopId: string) {
  const config = getCreditReminderConfig();
  if (!config.enabled || !isMailConfigured()) {
    return { sent: 0, failed: 0, skipped: true };
  }

  const now = new Date();
  const ledgers = await prisma.customerCreditLedger.findMany({
    where: {
      shopId,
      ...overdueLedgerWhere(now),
      customer: { isActive: true, email: { not: null } }
    },
    select: {
      customerId: true,
      dueDate: true,
      lastReminderSentAt: true
    }
  });

  const dueCustomerIds: string[] = [];
  for (const ledger of ledgers) {
    if (dueCustomerIds.includes(ledger.customerId)) {
      continue;
    }
    if (isLedgerReminderDue(ledger, config, now)) {
      dueCustomerIds.push(ledger.customerId);
    }
    if (dueCustomerIds.length >= config.maxPerRun) {
      break;
    }
  }

  let sent = 0;
  let failed = 0;

  for (const customerId of dueCustomerIds) {
    try {
      await sendCustomerCreditReminder({ shopId, customerId, trigger: 'AUTOMATED' });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error(
        `Credit reminder failed for customer ${customerId}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  if (sent > 0) {
    await prisma.notification.create({
      data: {
        shopId,
        type: NotificationType.SYSTEM,
        title: 'Overdue credit reminders sent',
        message: `Emailed ${sent} customer(s) about overdue receivables.`
      }
    });
  }

  await prisma.activityLog.create({
    data: {
      shopId,
      action: 'CREDIT_REMINDER_SCAN_COMPLETED',
      entityType: 'WorkerJob',
      entityId: jobId,
      description: `Credit reminder scan sent ${sent} email(s)${failed ? `, ${failed} failed` : ''}.`
    }
  });

  return { sent, failed, skipped: false };
}
