import PrintButton from '@/components/products/PrintButton';
import { getSaleStatusLabel } from '@/lib/business-labels';
import { getActiveShopContext } from '@/lib/auth/get-active-shop';
import { money } from '@/lib/format';
import { prisma } from '@/lib/prisma';

function parseDateBound(value: string | undefined, endOfDay: boolean) {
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

export default async function PrintSalesHistoryPage({
  searchParams
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const query = await searchParams;
  const { shopId, shop } = await getActiveShopContext();
  const [settings, sales] = await Promise.all([
    prisma.shopSetting.findUnique({ where: { shopId }, select: { currencySymbol: true } }),
    prisma.sale.findMany({
      where: {
        shopId,
        createdAt: {
          ...(parseDateBound(query.from, false) ? { gte: parseDateBound(query.from, false)! } : {}),
          ...(parseDateBound(query.to, true) ? { lte: parseDateBound(query.to, true)! } : {})
        }
      },
      orderBy: { createdAt: 'desc' }
    })
  ]);

  const currencySymbol = settings?.currencySymbol ?? '₱';
  const totalAmount = sales.reduce((sum, sale) => sum + Number(sale.totalAmount), 0);

  return (
    <main className="min-h-screen bg-stone-100 p-6 print:bg-white print:p-0">
      <div className="mx-auto max-w-5xl rounded-[32px] border border-stone-200 bg-white p-8 shadow-[0_24px_70px_-42px_rgba(28,25,23,0.28)] print:max-w-none print:rounded-none print:border-0 print:p-8 print:shadow-none">
        <div className="flex items-start justify-between gap-6 border-b border-stone-200 pb-6 print:hidden">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-emerald-700">Sales history</div>
            <h1 className="mt-2 text-3xl font-black text-stone-950">{shop.name}</h1>
          </div>
          <PrintButton label="Print" />
        </div>

        <div className="hidden border-b border-stone-200 pb-6 print:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-emerald-700">Sales history</div>
          <h1 className="mt-2 text-3xl font-black text-stone-950">{shop.name}</h1>
          {shop.address ? <div className="mt-2 text-sm text-stone-500">{shop.address}</div> : null}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm text-stone-600">
          <div>
            <span className="font-semibold text-stone-700">Range:</span> {query.from ?? 'earliest'} to {query.to ?? 'latest'}
          </div>
          <div>
            <span className="font-semibold text-stone-700">{sales.length}</span> transaction(s)
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-[24px] border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead className="bg-stone-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Sale</th>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Date</th>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Status</th>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Customer</th>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Payment</th>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Cashier</th>
                <th className="px-4 py-3 text-right font-semibold uppercase tracking-[0.12em] text-stone-500">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {sales.map((sale) => (
                <tr key={sale.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900">{sale.saleNumber}</div>
                    <div className="text-xs text-stone-500">{sale.receiptNumber}</div>
                  </td>
                  <td className="px-4 py-3 text-stone-700">{sale.createdAt.toLocaleString()}</td>
                  <td className="px-4 py-3 text-stone-700">{getSaleStatusLabel(sale.status)}</td>
                  <td className="px-4 py-3 text-stone-700">{sale.customerName ?? 'Walk-in customer'}</td>
                  <td className="px-4 py-3 text-stone-700">{sale.paymentMethod}</td>
                  <td className="px-4 py-3 text-stone-700">{sale.cashierName ?? 'Cashier'}</td>
                  <td className="px-4 py-3 text-right font-semibold text-stone-900">{money(Number(sale.totalAmount), currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {!sales.length ? (
            <div className="border-t border-stone-200 bg-stone-50 px-6 py-8 text-center text-sm text-stone-500">
              No sales matched this date range.
            </div>
          ) : null}
        </div>

        <div className="mt-6 ml-auto max-w-xs rounded-[24px] border border-stone-200 bg-stone-50 p-5">
          <div className="flex items-center justify-between text-lg font-black text-stone-950">
            <span>Total</span>
            <span>{money(totalAmount, currencySymbol)}</span>
          </div>
        </div>
      </div>
    </main>
  );
}
