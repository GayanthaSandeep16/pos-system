import { describe, expect, it } from 'vitest';
import { getCreditReminderConfig, isLedgerReminderDue } from '@/lib/credit-reminders';

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number, from = new Date('2026-07-03T12:00:00Z')) {
  return new Date(from.getTime() - days * DAY_MS);
}

describe('getCreditReminderConfig', () => {
  it('returns defaults for an empty environment', () => {
    expect(getCreditReminderConfig({} as NodeJS.ProcessEnv)).toEqual({
      enabled: true,
      graceDays: 0,
      repeatDays: 7,
      maxPerRun: 25
    });
  });

  it('parses configured values', () => {
    expect(
      getCreditReminderConfig({
        CREDIT_REMINDER_ENABLED: 'false',
        CREDIT_REMINDER_GRACE_DAYS: '3',
        CREDIT_REMINDER_REPEAT_DAYS: '14',
        CREDIT_REMINDER_MAX_PER_RUN: '5'
      } as NodeJS.ProcessEnv)
    ).toEqual({
      enabled: false,
      graceDays: 3,
      repeatDays: 14,
      maxPerRun: 5
    });
  });

  it('falls back to defaults for invalid values', () => {
    expect(
      getCreditReminderConfig({
        CREDIT_REMINDER_GRACE_DAYS: 'abc',
        CREDIT_REMINDER_REPEAT_DAYS: '-2',
        CREDIT_REMINDER_MAX_PER_RUN: '0'
      } as NodeJS.ProcessEnv)
    ).toEqual({
      enabled: true,
      graceDays: 0,
      repeatDays: 7,
      maxPerRun: 25
    });
  });
});

describe('isLedgerReminderDue', () => {
  const now = new Date('2026-07-03T12:00:00Z');
  const config = { graceDays: 0, repeatDays: 7 };

  it('is due when overdue and never reminded', () => {
    expect(isLedgerReminderDue({ dueDate: daysAgo(1), lastReminderSentAt: null }, config, now)).toBe(true);
  });

  it('is not due before the due date', () => {
    expect(
      isLedgerReminderDue({ dueDate: new Date(now.getTime() + DAY_MS), lastReminderSentAt: null }, config, now)
    ).toBe(false);
  });

  it('respects the grace period', () => {
    const graced = { graceDays: 5, repeatDays: 7 };
    expect(isLedgerReminderDue({ dueDate: daysAgo(3), lastReminderSentAt: null }, graced, now)).toBe(false);
    expect(isLedgerReminderDue({ dueDate: daysAgo(6), lastReminderSentAt: null }, graced, now)).toBe(true);
  });

  it('waits for the repeat interval after a reminder', () => {
    expect(
      isLedgerReminderDue({ dueDate: daysAgo(10), lastReminderSentAt: daysAgo(2) }, config, now)
    ).toBe(false);
    expect(
      isLedgerReminderDue({ dueDate: daysAgo(30), lastReminderSentAt: daysAgo(7) }, config, now)
    ).toBe(true);
  });
});
