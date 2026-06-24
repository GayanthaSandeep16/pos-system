import AppHeader from '@/components/layout/AppHeader';
import ReportsNav from '@/components/reports/ReportsNav';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { requirePagePermission } from '@/lib/authz';
import { money, shortDate } from '@/lib/format';
import { getSupplierHistoryData } from '@/lib/reporting';

const STATUS_TONE: Record<string, 'emerald' | 'blue' | 'amber' | 'stone' | 'red'> = {
  FULLY_RECEIVED: 'emerald',
  PARTIALLY_RECEIVED: 'blue',
  SENT: 'amber',
  DRAFT: 'stone',
  CANCELLED: 'red',
  CLOSED: 'stone'
};

export default async function SupplierHistoryPage() {
  const { shopId } = await requirePagePermission('VIEW_REPORTS');
  const report = await getSupplierHistoryData(shopId);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Supplier History"
        subtitle="Per-supplier purchase history, total spend, and last known product prices for the active catalog."
      />

      <ReportsNav />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="text-sm text-stone-500">Total suppliers</div>
          <div className="mt-2 text-3xl font-black text-stone-900">{report.totalSuppliers}</div>
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Total spend (invoiced)</div>
          <div className="mt-2 text-3xl font-black text-stone-900">{money(report.totalSpend, report.currencySymbol)}</div>
        </Card>
      </div>

      {report.rows.length === 0 ? (
        <Card>
          <div className="rounded-[22px] border border-dashed border-stone-300 bg-stone-50 py-10 text-center text-sm text-stone-500">
            No suppliers have been added yet.
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {report.rows.map((supplier) => (
            <Card key={supplier.id}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="text-lg font-black text-stone-900">{supplier.name}</div>
                  {supplier.contactName ? (
                    <div className="mt-0.5 text-sm text-stone-500">{supplier.contactName}</div>
                  ) : null}
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-stone-400">
                    {supplier.email ? <span>{supplier.email}</span> : null}
                    {supplier.phone ? <span>{supplier.phone}</span> : null}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-[20px] border border-stone-200 bg-stone-50 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Orders</div>
                    <div className="mt-1 text-xl font-black text-stone-900">{supplier.totalOrders}</div>
                  </div>
                  <div className="rounded-[20px] border border-stone-200 bg-stone-50 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Received</div>
                    <div className="mt-1 text-xl font-black text-stone-900">{supplier.receivedOrders}</div>
                  </div>
                  <div className="rounded-[20px] border border-stone-200 bg-stone-50 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Spend</div>
                    <div className="mt-1 text-base font-black text-emerald-700">{money(supplier.totalSpend, report.currencySymbol)}</div>
                  </div>
                </div>
              </div>

              {supplier.recentOrders.length > 0 ? (
                <div className="mt-5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">Recent orders</div>
                  <div className="overflow-hidden rounded-[20px] border border-stone-200">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-stone-50 text-xs text-stone-500">
                        <tr>
                          <th className="px-4 py-2.5">PO #</th>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Invoice total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {supplier.recentOrders.map((po) => (
                          <tr key={po.id} className="border-t border-stone-200 bg-white hover:bg-stone-50/70">
                            <td className="px-4 py-2.5 font-mono text-xs text-stone-700">{po.purchaseNumber}</td>
                            <td className="px-4 py-2.5 text-stone-500">{shortDate(po.createdAt)}</td>
                            <td className="px-4 py-2.5">
                              <Badge tone={STATUS_TONE[po.status] ?? 'stone'}>
                                {po.status.replaceAll('_', ' ').toLowerCase()}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-stone-900">
                              {po.invoiceTotal !== null
                                ? money(po.invoiceTotal, report.currencySymbol)
                                : <span className="font-normal text-stone-400">No invoice</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {supplier.productPrices.length > 0 ? (
                <div className="mt-5">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">Product price reference</div>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {supplier.productPrices.map((spp) => (
                      <div key={spp.productId} className="rounded-[18px] border border-stone-200 bg-stone-50 px-3 py-2.5">
                        <div className="text-sm font-semibold text-stone-900">{spp.productName}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <div className="text-sm font-bold text-emerald-700">{money(spp.lastPrice, report.currencySymbol)}</div>
                          <div className="text-xs text-stone-400">{shortDate(spp.lastPurchasedAt)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {supplier.lastOrderDate ? (
                <div className="mt-3 text-xs text-stone-400">Last order {shortDate(supplier.lastOrderDate)}</div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
