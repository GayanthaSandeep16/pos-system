import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api';
import { requireRole } from '@/lib/authz';
import { CreditReminderError, sendCustomerCreditReminder } from '@/lib/credit-reminders';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { shopId, userId } = await requireRole('MANAGER');
    const { id } = await params;

    const result = await sendCustomerCreditReminder({
      shopId,
      customerId: id,
      trigger: 'MANUAL',
      userId
    });

    return NextResponse.json({ reminder: result });
  } catch (error) {
    if (error instanceof CreditReminderError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return apiErrorResponse(error, 'Unable to send the overdue reminder email.');
  }
}
