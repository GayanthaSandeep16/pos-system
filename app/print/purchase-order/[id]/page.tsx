import { notFound } from 'next/navigation';
import PrintButton from '@/components/products/PrintButton';
import { getActiveShopContext } from '@/lib/auth/get-active-shop';
import { money } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getPurchaseStatusLabel } from '@/lib/purchases';

export default async function PrintPurchaseOrderPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ autoprint?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { shopId, shop } = await getActiveShopContext();

  const [purchase, settings] = await Promise.all([
    prisma.purchaseOrder.findFirst({
      where: { id, shopId },
      include: {
        supplier: true,
        items: {
          orderBy: [{ productName: 'asc' }]
        }
      }
    }),
    prisma.shopSetting.findUnique({ where: { shopId }, select: { currencySymbol: true } })
  ]);

  if (!purchase) {
    return notFound();
  }

  const currencySymbol = settings?.currencySymbol ?? '₱';

  return (
    <main className="min-h-screen bg-stone-100 p-6 print:bg-white print:p-0">
      {query.autoprint === '1' ? <script dangerouslySetInnerHTML={{ __html: 'window.addEventListener("load",()=>window.print())' }} /> : null}
      <div className="mx-auto max-w-4xl rounded-[32px] border border-stone-200 bg-white p-8 shadow-[0_24px_70px_-42px_rgba(28,25,23,0.28)] print:max-w-none print:rounded-none print:border-0 print:p-8 print:shadow-none">
        <div className="flex items-start justify-between gap-6 border-b border-stone-200 pb-6">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-emerald-700 print:hidden">Purchase order</div>
            <h1 className="mt-2 text-3xl font-black text-stone-950">{shop.name}</h1>
            <div className="mt-3 space-y-1 text-sm text-stone-500">
              {shop.address ? <div>{shop.address}</div> : null}
              {shop.phone ? <div>{shop.phone}</div> : null}
              {shop.email ? <div>{shop.email}</div> : null}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-stone-400">Purchase order</div>
            <div className="mt-1 text-2xl font-black text-emerald-700">{purchase.purchaseNumber}</div>
            <div className="mt-3 text-sm text-stone-500">Status: {getPurchaseStatusLabel(purchase.status)}</div>
            <div className="text-sm text-stone-500">Created {purchase.createdAt.toLocaleString()}</div>
            {purchase.receivedAt ? <div className="text-sm text-stone-500">Received {purchase.receivedAt.toLocaleString()}</div> : null}
          </div>
        </div>

        <div className="mt-6 flex justify-end print:hidden">
          <PrintButton label="Print" />
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-[24px] border border-stone-200 bg-stone-50 px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">Supplier</div>
            <div className="mt-2 text-lg font-bold text-stone-950">{purchase.supplier.name}</div>
            {purchase.supplier.contactName ? <div className="mt-1 text-sm text-stone-500">{purchase.supplier.contactName}</div> : null}
            {purchase.supplier.phone ? <div className="text-sm text-stone-500">{purchase.supplier.phone}</div> : null}
            {purchase.supplier.email ? <div className="text-sm text-stone-500">{purchase.supplier.email}</div> : null}
            {purchase.supplier.address ? <div className="mt-1 text-sm text-stone-500">{purchase.supplier.address}</div> : null}
          </div>
          <div className="rounded-[24px] border border-stone-200 bg-stone-50 px-5 py-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">Notes</div>
            <div className="mt-2 text-sm text-stone-600">{purchase.notes || 'No notes recorded.'}</div>
          </div>
        </div>

        <div className="mt-8 overflow-hidden rounded-[24px] border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead className="bg-stone-50">
              <tr>
                <th className="px-4 py-3 text-left font-semibold uppercase tracking-[0.12em] text-stone-500">Item</th>
                <th className="px-4 py-3 text-right font-semibold uppercase tracking-[0.12em] text-stone-500">Ordered</th>
                <th className="px-4 py-3 text-right font-semibold uppercase tracking-[0.12em] text-stone-500">Received</th>
                <th className="px-4 py-3 text-right font-semibold uppercase tracking-[0.12em] text-stone-500">Unit cost</th>
                <th className="px-4 py-3 text-right font-semibold uppercase tracking-[0.12em] text-stone-500">Line total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 bg-white">
              {purchase.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900">{item.productName}</div>
                  </td>
                  <td className="px-4 py-3 text-right text-stone-700">{Number(item.qty)}</td>
                  <td className="px-4 py-3 text-right text-stone-700">{Number(item.receivedBaseQty)}</td>
                  <td className="px-4 py-3 text-right text-stone-700">{money(Number(item.unitCost), currencySymbol)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-stone-900">{money(Number(item.lineTotal), currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-8 ml-auto max-w-sm space-y-2 rounded-[24px] border border-stone-200 bg-stone-50 p-5">
          <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-lg font-black text-stone-950">
            <span>Total</span>
            <span>{money(Number(purchase.totalAmount), currencySymbol)}</span>
          </div>
        </div>
      </div>
    </main>
  );
}
