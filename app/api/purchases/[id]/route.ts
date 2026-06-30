import { NextResponse } from 'next/server';
import {
  purchaseReceiveSchema,
  purchaseStatusUpdateSchema
} from '@/lib/auth/validation';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { normalizeText } from '@/lib/inventory';
import { logActivity } from '@/lib/activity';
import {
  getPurchaseDetailOrThrow,
  PurchaseOperationError,
  receivePurchaseOrder,
  updatePurchaseStatus
} from '@/lib/purchase-operations';
import { prisma } from '@/lib/prisma';
import { serializePurchase } from '@/lib/purchases';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { shopId, userId } = await requireRole('MANAGER');
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { action?: string };

    if (!body.action) {
      return NextResponse.json({ error: 'Select a purchase action first.' }, { status: 400 });
    }

    const purchase = await prisma.$transaction(async (tx) => {
      const existingPurchase = await getPurchaseDetailOrThrow(tx, id, shopId);

      switch (body.action) {
        case 'UPDATE_STATUS': {
          const parsed = purchaseStatusUpdateSchema.safeParse(body);

          if (!parsed.success) {
            return NextResponse.json(
              { error: parsed.error.issues[0]?.message ?? 'Invalid purchase update.' },
              { status: 400 }
            );
          }

          if (parsed.data.status === existingPurchase.status) {
            if (parsed.data.notes === undefined) {
              return NextResponse.json({ error: 'No purchase changes were provided.' }, { status: 400 });
            }

            await tx.purchaseOrder.update({
              where: { id: existingPurchase.id },
              data: {
                notes: normalizeText(parsed.data.notes)
              }
            });

            await logActivity({
              tx,
              shopId,
              userId,
              action: 'PURCHASE_UPDATED',
              entityType: 'PurchaseOrder',
              entityId: existingPurchase.id,
              description: `Updated notes for purchase ${existingPurchase.purchaseNumber}.`
            });
          } else {
            await updatePurchaseStatus({
              tx,
              purchase: existingPurchase,
              shopId,
              userId,
              nextStatus: parsed.data.status,
              notes: parsed.data.notes
            });
          }

          break;
        }
        case 'RECEIVE': {
          const parsed = purchaseReceiveSchema.safeParse(body);

          if (!parsed.success) {
            return NextResponse.json(
              { error: parsed.error.issues[0]?.message ?? 'Invalid receive payload.' },
              { status: 400 }
            );
          }

          await receivePurchaseOrder({
            tx,
            purchase: existingPurchase,
            shopId,
            userId,
            notes: parsed.data.notes
          });

          break;
        }
        default:
          return NextResponse.json({ error: 'Unsupported purchase action.' }, { status: 400 });
      }

      return getPurchaseDetailOrThrow(tx, id, shopId);
    });

    if (purchase instanceof NextResponse) {
      return purchase;
    }

    return NextResponse.json({
      purchase: serializePurchase(purchase)
    });
  } catch (error) {
    if (error instanceof PurchaseOperationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return apiErrorResponse(error, 'Unable to update purchase.');
  }
}
