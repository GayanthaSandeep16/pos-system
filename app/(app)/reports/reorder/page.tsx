import AppHeader from '@/components/layout/AppHeader';
import ReportsNav from '@/components/reports/ReportsNav';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { requirePagePermission } from '@/lib/authz';
import { money } from '@/lib/format';
import { getReorderReportData } from '@/lib/reporting';
import { stockLevelLabel } from '@/lib/inventory';

export default async function ReorderReportPage() {
  const { shopId } = await requirePagePermission('VIEW_REPORTS');
  const report = await getReorderReportData(shopId);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Reorder Report"
        subtitle="Products at or below their reorder point, ranked by urgency. Use this to drive purchase orders before stock-outs."
      />

      <ReportsNav />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <div className="text-sm text-stone-500">Total to reorder</div>
          <div className="mt-2 text-3xl font-black text-stone-900">{report.rows.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Out of stock</div>
          <div className="mt-2 text-3xl font-black text-red-700">{report.outOfStockCount}</div>
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Low stock</div>
          <div className="mt-2 text-3xl font-black text-amber-700">{report.lowStockCount}</div>
        </Card>
      </div>

      <Card>
        {report.rows.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-stone-300 bg-stone-50 py-10 text-center text-sm text-stone-500">
            All products are above their reorder points. Nothing to order right now.
          </div>
        ) : (
          <div className="overflow-hidden rounded-[26px] border border-stone-200">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-stone-50 text-stone-500">
                  <tr>
                    <th className="px-4 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Category</th>
                    <th className="px-4 py-3.5 text-right">On hand</th>
                    <th className="px-4 py-3.5 text-right">Reorder at</th>
                    <th className="px-4 py-3.5 text-right">Suggest order</th>
                    <th className="px-4 py-3.5">Unit</th>
                    <th className="px-4 py-3.5">Primary supplier</th>
                    <th className="px-4 py-3.5">Last cost</th>
                    <th className="px-4 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr key={row.id} className="border-t border-stone-200 bg-white transition hover:bg-stone-50/70">
                      <td className="px-4 py-3 font-semibold text-stone-900">{row.name}</td>
                      <td className="px-4 py-3 text-stone-500">{row.categoryName}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-stone-900">{row.stockQty}</td>
                      <td className="px-4 py-3 text-right text-stone-500">{row.reorderPoint}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                        {row.suggestedOrderQty > 0 ? row.suggestedOrderQty : '—'}
                      </td>
                      <td className="px-4 py-3 text-stone-500">{row.unitName}</td>
                      <td className="px-4 py-3 text-stone-600">
                        {row.primarySupplier ?? <span className="text-stone-400">None recorded</span>}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {row.primarySupplierLastPrice !== null
                          ? money(row.primarySupplierLastPrice, report.currencySymbol)
                          : <span className="text-stone-400">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={row.stockLevel === 'OUT_OF_STOCK' ? 'red' : 'amber'}>
                          {stockLevelLabel(row.stockLevel)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
