import AppHeader from '@/components/layout/AppHeader';
import ReportsNav from '@/components/reports/ReportsNav';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { requirePagePermission } from '@/lib/authz';
import { money, shortDate } from '@/lib/format';
import { getStockAgingReportData } from '@/lib/reporting';

export default async function StockAgingReportPage() {
  const { shopId } = await requirePagePermission('VIEW_REPORTS');
  const report = await getStockAgingReportData(shopId);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Stock Aging"
        subtitle="Products with stock on hand ranked by days since last sale. Items not sold in 90+ days are flagged as potential dead stock."
      />

      <ReportsNav />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <div className="text-sm text-stone-500">Products with stock</div>
          <div className="mt-2 text-3xl font-black text-stone-900">{report.totalStockedProducts}</div>
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Dead stock items (90+ days)</div>
          <div className="mt-2 text-3xl font-black text-red-700">{report.deadStockCount}</div>
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Dead stock cost value</div>
          <div className="mt-2 text-3xl font-black text-red-700">{money(report.deadStockValue, report.currencySymbol)}</div>
        </Card>
      </div>

      <Card>
        {report.rows.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-stone-300 bg-stone-50 py-10 text-center text-sm text-stone-500">
            No products with stock on hand.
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
                    <th className="px-4 py-3.5">Unit</th>
                    <th className="px-4 py-3.5 text-right">Cost value</th>
                    <th className="px-4 py-3.5">Last sold</th>
                    <th className="px-4 py-3.5 text-right">Days idle</th>
                    <th className="px-4 py-3.5">Flag</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-t border-stone-200 transition hover:bg-stone-50/70 ${row.isDeadStock ? 'bg-red-50/30' : 'bg-white'}`}
                    >
                      <td className="px-4 py-3 font-semibold text-stone-900">{row.name}</td>
                      <td className="px-4 py-3 text-stone-500">{row.categoryName}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-stone-900">{row.stockQty}</td>
                      <td className="px-4 py-3 text-stone-500">{row.unitName}</td>
                      <td className="px-4 py-3 text-right font-semibold text-stone-900">
                        {money(row.costValue, report.currencySymbol)}
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {row.lastSaleDate
                          ? shortDate(row.lastSaleDate)
                          : <span className="text-stone-400">Never sold</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.daysSinceLastSale !== null
                          ? (
                            <span className={row.daysSinceLastSale >= 90 ? 'font-bold text-red-700' : 'text-stone-600'}>
                              {row.daysSinceLastSale}d
                            </span>
                          )
                          : <span className="text-stone-400">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {row.isDeadStock
                          ? <Badge tone="red">Dead stock</Badge>
                          : <Badge tone="emerald">Active</Badge>}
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
