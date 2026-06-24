import { notFound } from 'next/navigation';
import { getActiveShopContext } from '@/lib/auth/get-active-shop';
import { prisma } from '@/lib/prisma';
import { money, shortDate } from '@/lib/format';
import { roundCurrency } from '@/lib/inventory';

export default async function PrintInvoicePage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { shopId, shop } = await getActiveShopContext();
  const { id } = await params;

  const [sale, settings] = await Promise.all([
    prisma.sale.findFirst({
      where: { id, shopId },
      include: {
        items: {
          include: {
            product: {
              include: {
                baseUnitOfMeasure: { select: { name: true } }
              }
            }
          }
        },
        customer: {
          select: {
            firstName: true,
            lastName: true,
            businessName: true,
            taxId: true,
            address: true,
            email: true,
            phone: true,
            type: true
          }
        },
        customerCreditLedger: {
          select: { dueDate: true, balance: true, status: true }
        },
        payments: { orderBy: { createdAt: 'asc' } }
      }
    }),
    prisma.shopSetting.findUnique({ where: { shopId } })
  ]);

  if (!sale) return notFound();

  const currencySymbol = settings?.currencySymbol ?? '₱';
  const taxRate = Number(settings?.taxRate ?? 0);
  const taxMode = settings?.taxMode ?? 'EXCLUSIVE';

  const subtotalAfterDiscount = roundCurrency(Number(sale.subtotal) - Number(sale.discountAmount));

  let taxAmount: number;
  if (taxMode === 'INCLUSIVE' && taxRate > 0) {
    taxAmount = roundCurrency(subtotalAfterDiscount * taxRate / (100 + taxRate));
  } else if (taxMode === 'EXCLUSIVE' && taxRate > 0) {
    taxAmount = roundCurrency(subtotalAfterDiscount * taxRate / 100);
  } else {
    taxAmount = 0;
  }

  const totalAmount = Number(sale.totalAmount);

  const customerName =
    sale.customer?.businessName ??
    ([sale.customer?.firstName, sale.customer?.lastName].filter(Boolean).join(' ') ||
    (sale.customerName ?? 'Walk-in Customer'));

  const balanceColor = sale.customerCreditLedger?.status === 'OPEN' ? '#dc2626' : '#16a34a';

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Invoice {sale.saleNumber} — {shop.name}</title>
        <style>{`
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: system-ui, -apple-system, sans-serif; font-size: 13px; color: #1c1917; background: white; }
          @page { size: A4; margin: 18mm 18mm 18mm 18mm; }
          @media print { .no-print { display: none !important; } }
          .page { max-width: 794px; margin: 0 auto; padding: 32px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; padding-bottom: 24px; border-bottom: 2px solid #e7e5e4; }
          .shop-name { font-size: 22px; font-weight: 900; color: #1c1917; }
          .shop-meta { font-size: 12px; color: #78716c; margin-top: 6px; line-height: 1.7; }
          .invoice-meta { text-align: right; }
          .invoice-title { font-size: 28px; font-weight: 900; color: #059669; letter-spacing: -0.02em; }
          .invoice-num { font-size: 13px; color: #78716c; margin-top: 4px; }
          .invoice-due { font-size: 13px; color: #dc2626; font-weight: 600; margin-top: 4px; }
          .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-bottom: 28px; }
          .party-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: #a8a29e; margin-bottom: 8px; }
          .party-name { font-size: 15px; font-weight: 800; color: #1c1917; line-height: 1.3; }
          .party-detail { font-size: 12px; color: #78716c; line-height: 1.7; margin-top: 4px; }
          .tin-badge { display: inline-block; background: #f5f5f4; border: 1px solid #e7e5e4; border-radius: 6px; padding: 2px 8px; font-size: 11px; font-weight: 600; color: #57534e; margin-top: 6px; }
          .status-pill { display: inline-flex; align-items: center; border-radius: 8px; padding: 4px 10px; font-size: 12px; font-weight: 600; margin-top: 10px; }
          .status-credit { background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; }
          .status-paid { background: #f0fdf4; border: 1px solid #bbf7d0; color: #16a34a; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          thead th { background: #f5f5f4; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #78716c; padding: 10px 12px; border-bottom: 1px solid #e7e5e4; }
          th.right, td.right { text-align: right; }
          tbody td { padding: 10px 12px; border-bottom: 1px solid #f5f5f4; vertical-align: top; }
          tbody tr:last-child td { border-bottom: none; }
          .item-name { font-weight: 600; color: #1c1917; }
          .item-variant { font-size: 11px; color: #a8a29e; margin-top: 2px; }
          .totals { display: flex; justify-content: flex-end; margin-bottom: 24px; }
          .totals-box { min-width: 260px; border-top: 1px solid #e7e5e4; padding-top: 12px; }
          .totals-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 13px; color: #57534e; }
          .totals-row.discount { color: #dc2626; }
          .totals-row.grand { font-size: 16px; font-weight: 900; color: #1c1917; border-top: 2px solid #1c1917; margin-top: 6px; padding-top: 10px; }
          .totals-row.balance { font-weight: 700; color: ${balanceColor}; }
          .payments-section { border-top: 1px solid #e7e5e4; padding-top: 16px; margin-bottom: 24px; }
          .section-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: #a8a29e; margin-bottom: 10px; }
          .payment-row { display: flex; justify-content: space-between; font-size: 12px; color: #57534e; padding: 3px 0; }
          .footer { border-top: 1px solid #e7e5e4; padding-top: 16px; font-size: 11px; color: #a8a29e; text-align: center; line-height: 1.6; }
          .print-btn { position: fixed; bottom: 24px; right: 24px; background: #059669; color: white; border: none; border-radius: 12px; padding: 12px 24px; font-size: 14px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.15); transition: background 0.15s; }
          .print-btn:hover { background: #047857; }
        `}</style>
      </head>
      <body>
        <div className="page">
          <div className="header">
            <div>
              <div className="shop-name">{shop.name}</div>
              <div className="shop-meta">
                {shop.address ? <div>{shop.address}</div> : null}
                {shop.taxId ? <div>TIN: {shop.taxId}</div> : null}
              </div>
            </div>
            <div className="invoice-meta">
              <div className="invoice-title">INVOICE</div>
              <div className="invoice-num">{sale.saleNumber}</div>
              <div className="invoice-num">{shortDate(sale.createdAt)}</div>
              {sale.isCreditSale && sale.customerCreditLedger ? (
                <div className="invoice-due">Due: {shortDate(sale.customerCreditLedger.dueDate)}</div>
              ) : null}
            </div>
          </div>

          <div className="parties">
            <div>
              <div className="party-label">Bill from</div>
              <div className="party-name">{shop.name}</div>
              {shop.address ? <div className="party-detail">{shop.address}</div> : null}
              {shop.taxId ? <div><span className="tin-badge">TIN {shop.taxId}</span></div> : null}
            </div>
            <div>
              <div className="party-label">Bill to</div>
              <div className="party-name">{customerName}</div>
              {sale.customer?.address ? <div className="party-detail">{sale.customer.address}</div> : null}
              {(sale.customerPhone ?? sale.customer?.phone) ? (
                <div className="party-detail">{sale.customerPhone ?? sale.customer?.phone}</div>
              ) : null}
              {sale.customer?.email ? <div className="party-detail">{sale.customer.email}</div> : null}
              {sale.customer?.taxId ? <div><span className="tin-badge">TIN {sale.customer.taxId}</span></div> : null}
              {sale.isCreditSale ? (
                <div className="status-pill status-credit">
                  Credit — due {sale.customerCreditLedger ? shortDate(sale.customerCreditLedger.dueDate) : 'on agreed terms'}
                </div>
              ) : (
                <div className="status-pill status-paid">Paid</div>
              )}
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style={{ width: '42%' }}>Description</th>
                <th className="right" style={{ width: '11%' }}>Qty</th>
                <th style={{ width: '10%' }}>Unit</th>
                <th className="right" style={{ width: '18%' }}>Unit price</th>
                <th className="right" style={{ width: '19%' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="item-name">{item.productName}</div>
                    {item.variantLabel ? <div className="item-variant">{item.variantLabel}</div> : null}
                  </td>
                  <td className="right">{Number(item.qty)}</td>
                  <td>{item.product.baseUnitOfMeasure?.name ?? ''}</td>
                  <td className="right">{money(Number(item.unitPrice), currencySymbol)}</td>
                  <td className="right">{money(Number(item.lineTotal), currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="totals">
            <div className="totals-box">
              <div className="totals-row">
                <span>Subtotal</span>
                <span>{money(Number(sale.subtotal), currencySymbol)}</span>
              </div>
              {Number(sale.discountAmount) > 0 ? (
                <div className="totals-row discount">
                  <span>Discount</span>
                  <span>−{money(Number(sale.discountAmount), currencySymbol)}</span>
                </div>
              ) : null}
              {taxRate > 0 ? (
                <div className="totals-row">
                  <span>VAT {taxMode === 'INCLUSIVE' ? 'incl. ' : ''}({taxRate}%)</span>
                  <span>{money(taxAmount, currencySymbol)}</span>
                </div>
              ) : null}
              <div className="totals-row grand">
                <span>Total</span>
                <span>{money(totalAmount, currencySymbol)}</span>
              </div>
              {sale.isCreditSale && sale.customerCreditLedger ? (
                <div className="totals-row balance">
                  <span>Balance due</span>
                  <span>{money(Number(sale.customerCreditLedger.balance), currencySymbol)}</span>
                </div>
              ) : null}
            </div>
          </div>

          {sale.payments.length > 0 ? (
            <div className="payments-section">
              <div className="section-label">Payments received</div>
              {sale.payments.map((payment) => (
                <div key={payment.id} className="payment-row">
                  <span>
                    {payment.method}
                    {payment.referenceNumber ? ` — Ref: ${payment.referenceNumber}` : ''}
                  </span>
                  <span>{money(Number(payment.amount), currencySymbol)}</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="footer">
            {settings?.receiptFooter ?? `Thank you for your business with ${shop.name}.`}
          </div>
        </div>

        <button
          id="invoice-print-btn"
          className="print-btn no-print"
        >
          Print Invoice
        </button>

        <script
          dangerouslySetInnerHTML={{
            __html: `document.getElementById('invoice-print-btn').addEventListener('click', function() { window.print(); });`
          }}
        />
      </body>
    </html>
  );
}
