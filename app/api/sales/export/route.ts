import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { getSaleStatusLabel } from '@/lib/business-labels';
import { prisma } from '@/lib/prisma';

function csvCell(value: string | number | null | undefined) {
  const normalized = value == null ? '' : String(value);
  return `"${normalized.replace(/"/g, '""')}"`;
}

function parseDateBound(value: string | null, endOfDay: boolean) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  if (endOfDay) {
    parsed.setHours(23, 59, 59, 999);
  } else {
    parsed.setHours(0, 0, 0, 0);
  }

  return parsed;
}

export async function GET(request: Request) {
  try {
    const { shopId, shop } = await requirePermission('VIEW_REPORTS');
    const { searchParams } = new URL(request.url);
    const from = parseDateBound(searchParams.get('from'), false);
    const to = parseDateBound(searchParams.get('to'), true);

    const sales = await prisma.sale.findMany({
      where: {
        shopId,
        createdAt: {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {})
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const header = [
      'Sale Number',
      'Receipt Number',
      'Date',
      'Status',
      'Customer',
      'Payment Method',
      'Credit Sale',
      'Cashier',
      'Subtotal',
      'Discount',
      'Tax',
      'Total'
    ];
    const rows = sales.map((sale) => [
      sale.saleNumber,
      sale.receiptNumber,
      sale.createdAt.toISOString(),
      getSaleStatusLabel(sale.status),
      sale.customerName ?? 'Walk-in customer',
      sale.paymentMethod,
      sale.isCreditSale ? 'Yes' : 'No',
      sale.cashierName ?? 'Cashier',
      sale.subtotal.toString(),
      sale.discountAmount.toString(),
      sale.taxAmount.toString(),
      sale.totalAmount.toString()
    ]);

    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
    const fileName = `${shop.slug}-sales-export.csv`;

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}"`
      }
    });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to export sales.');
  }
}
