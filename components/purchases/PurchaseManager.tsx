'use client';

import Link from 'next/link';
import { useState } from 'react';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { dateTime, money } from '@/lib/format';
import {
  CreatePurchaseStatus,
  getPurchaseReceivedQty,
  getPurchaseRemainingQty,
  getPurchaseStatusLabel,
  purchaseStatusTone
} from '@/lib/purchases';

type Supplier = { id: string; name: string };
type Product = {
  id: string;
  name: string;
  cost: string;
  stockQty: number;
};
type PurchaseItem = {
  id: string;
  productId: string;
  receivedBaseQty: number;
  productName: string;
  qty: number;
  unitCost: string;
  lineTotal: string;
};
type PurchaseReceiptItem = {
  id: string;
  purchaseItemId: string;
  productId: string;
  qtyReceived: number;
  createdAt: string;
  product: { id: string; name: string };
};
type PurchaseReceipt = {
  id: string;
  receivedAt: string;
  notes: string | null;
  createdAt: string;
  receivedByUser: { id: string; name: string | null; email: string };
  items: PurchaseReceiptItem[];
};
export type Purchase = {
  id: string;
  purchaseNumber: string;
  totalAmount: string;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  receivedAt: string | null;
  supplier: { name: string };
  items: PurchaseItem[];
  receipts?: PurchaseReceipt[];
};
type Line = {
  productId: string;
  productName: string;
  qty: number;
  unitCost: number;
};
type ReceiptDraft = {
  receivedAt: string;
  notes: string;
  items: Record<string, string>;
};

function toDateInputValue(value = new Date()) {
  const offset = value.getTimezoneOffset();
  return new Date(value.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function isReceivable(status: string) {
  return status === 'DRAFT' || status === 'SENT' || status === 'PARTIALLY_RECEIVED';
}

function getAvailableStatusActions(status: string) {
  switch (status) {
    case 'DRAFT':
      return ['SENT', 'CANCELLED'] as const;
    case 'SENT':
      return ['DRAFT', 'CANCELLED'] as const;
    case 'PARTIALLY_RECEIVED':
      return ['CLOSED'] as const;
    case 'FULLY_RECEIVED':
      return ['CLOSED'] as const;
    default:
      return [] as const;
  }
}

function getStatusButtonLabel(status: string) {
  switch (status) {
    case 'SENT':
      return 'Mark as order sent';
    case 'DRAFT':
      return 'Move back to awaiting send';
    case 'CANCELLED':
      return 'Cancel purchase';
    case 'CLOSED':
      return 'Close purchase';
    default:
      return getPurchaseStatusLabel(status);
  }
}

function initializeReceiptDraft(purchase: Purchase): ReceiptDraft {
  return {
    receivedAt: toDateInputValue(),
    notes: '',
    items: Object.fromEntries(
      purchase.items.map((item) => [item.id, String(getPurchaseRemainingQty(item))])
    )
  };
}

export default function PurchaseManager({
  suppliers,
  products,
  purchases,
  currencySymbol
}: {
  suppliers: Supplier[];
  products: Product[];
  purchases: Purchase[];
  currencySymbol: string;
}) {
  const [history, setHistory] = useState(purchases);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [status, setStatus] = useState<CreatePurchaseStatus>('DRAFT');
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id ?? '');
  const [qty, setQty] = useState('1');
  const [unitCost, setUnitCost] = useState(products[0]?.cost ?? '0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [receiptDrafts, setReceiptDrafts] = useState<Record<string, ReceiptDraft>>({});
  const [activeReceiptId, setActiveReceiptId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyPurchaseId, setBusyPurchaseId] = useState<string | null>(null);

  const selectedProduct = products.find((product) => product.id === selectedProductId);
  const lineTotal = lines.reduce((sum, line) => sum + line.qty * line.unitCost, 0);
  const canCreatePurchase = suppliers.length > 0 && products.length > 0;
  const missingSetup = [
    suppliers.length === 0 ? { href: '/suppliers', label: 'Add a supplier' } : null,
    products.length === 0 ? { href: '/products', label: 'Add a product' } : null
  ].filter((item): item is { href: string; label: string } => Boolean(item));

  function replacePurchase(updatedPurchase: Purchase) {
    setHistory((currentHistory) =>
      currentHistory.map((purchase) => (purchase.id === updatedPurchase.id ? updatedPurchase : purchase))
    );
  }

  function addLine() {
    setError('');
    setSuccess('');

    if (!selectedProduct) {
      setError('Please select a product.');
      return;
    }

    const parsedQty = Number(qty);
    const parsedCost = Number(unitCost);

    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('Quantity must be greater than zero.');
      return;
    }

    if (!Number.isFinite(parsedCost) || parsedCost < 0) {
      setError('Unit cost must be zero or greater.');
      return;
    }

    setLines((currentLines) => {
      const existing = currentLines.find((line) => line.productId === selectedProduct.id);
      if (existing) {
        return currentLines.map((line) =>
          line.productId === selectedProduct.id
            ? { ...line, qty: line.qty + parsedQty, unitCost: parsedCost }
            : line
        );
      }

      return [
        ...currentLines,
        {
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          qty: parsedQty,
          unitCost: parsedCost
        }
      ];
    });
    setQty('1');
  }

  function removeLine(productId: string) {
    setLines((currentLines) => currentLines.filter((line) => line.productId !== productId));
  }

  async function createPurchase() {
    setError('');
    setSuccess('');

    if (!supplierId) {
      setError('Please select a supplier.');
      return;
    }

    if (!lines.length) {
      setError('Add at least one purchase line.');
      return;
    }

    setLoading(true);

    const response = await fetch('/api/purchases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        supplierId,
        status,
        notes: notes || null,
        items: lines.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          unitCost: line.unitCost
        }))
      })
    });

    const data = await response.json().catch(() => ({ error: 'Failed to create purchase.' }));
    setLoading(false);

    if (!response.ok) {
      setError(data.error ?? 'Failed to create purchase.');
      return;
    }

    setHistory((currentHistory) => [data.purchase, ...currentHistory]);
    setLines([]);
    setNotes('');
    setStatus('DRAFT');
    setSuccess(
      status === 'FULLY_RECEIVED'
        ? 'Purchase created and fully received.'
        : status === 'SENT'
          ? 'Purchase order created and marked as sent.'
          : 'Purchase saved as awaiting send.'
    );
  }

  async function updateStatus(purchaseId: string, nextStatus: string) {
    setBusyPurchaseId(purchaseId);
    setError('');
    setSuccess('');

    const response = await fetch(`/api/purchases/${purchaseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_STATUS', status: nextStatus })
    });

    const data = await response.json().catch(() => ({ error: 'Failed to update purchase.' }));
    setBusyPurchaseId(null);

    if (!response.ok) {
      setError(data.error ?? 'Failed to update purchase.');
      return;
    }

    replacePurchase(data.purchase);
    setSuccess(`Purchase ${getStatusButtonLabel(nextStatus).toLowerCase()}.`);
  }

  async function receivePurchase(purchase: Purchase) {
    const draft = receiptDrafts[purchase.id] ?? initializeReceiptDraft(purchase);
    const items = purchase.items
      .map((item) => ({
        purchaseItemId: item.id,
        qtyReceived: Number(draft.items[item.id] ?? 0)
      }))
      .filter((item) => Number.isFinite(item.qtyReceived) && item.qtyReceived > 0);

    if (!items.length) {
      setError('Enter a quantity for at least one item before saving the delivery.');
      return;
    }

    setBusyPurchaseId(purchase.id);
    setError('');
    setSuccess('');

    const response = await fetch(`/api/purchases/${purchase.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RECEIVE',
        receivedAt: draft.receivedAt,
        notes: draft.notes || null,
        items
      })
    });

    const data = await response.json().catch(() => ({ error: 'Failed to record receipt.' }));
    setBusyPurchaseId(null);

    if (!response.ok) {
      setError(data.error ?? 'Failed to record receipt.');
      return;
    }

    replacePurchase(data.purchase);
    setReceiptDrafts((current) => ({
      ...current,
      [purchase.id]: initializeReceiptDraft(data.purchase)
    }));
    setActiveReceiptId(null);
    setSuccess('Delivery received and inventory updated.');
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
      <Card>
        <div id="record-purchase" className="mb-4 text-lg font-black text-stone-900">Purchase order entry</div>
        {!canCreatePurchase ? (
          <div className="space-y-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-5 text-sm text-stone-600">
            <div className="font-semibold text-stone-900">New purchase orders are unavailable until the branch has supplier and product records.</div>
            <div>Complete the missing setup below, then return here to create operational purchase orders without relying on starter data.</div>
            <div className="flex flex-wrap gap-3">
              {missingSetup.map((item) => (
                <Link key={item.href} href={item.href} className="font-semibold text-emerald-700 hover:text-emerald-800">
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <select
              className="w-full rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm"
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
            >
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>

            <select
              className="w-full rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm"
              value={status}
              onChange={(event) => setStatus(event.target.value as CreatePurchaseStatus)}
            >
              <option value="DRAFT">Save as awaiting send</option>
              <option value="SENT">Save as order sent</option>
              <option value="FULLY_RECEIVED">Create and receive immediately</option>
            </select>

            <div className="grid gap-3 md:grid-cols-3">
              <select
                className="rounded-xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm"
                value={selectedProductId}
                onChange={(event) => {
                  setSelectedProductId(event.target.value);
                  const hit = products.find((product) => product.id === event.target.value);
                  if (hit) {
                    setUnitCost(hit.cost);
                  }
                }}
              >
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
              <Input type="number" min={1} value={qty} onChange={(event) => setQty(event.target.value)} />
              <Input type="number" step="0.01" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} />
            </div>

            {selectedProduct ? (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
                Current stock for <span className="font-semibold text-stone-900">{selectedProduct.name}</span>: {selectedProduct.stockQty} units
              </div>
            ) : null}

            <Button type="button" variant="secondary" onClick={addLine}>Add line</Button>
            <textarea
              className="min-h-24 w-full rounded-2xl border border-stone-200 bg-white/88 px-4 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 hover:border-stone-300 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
              placeholder="Purchase notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />

            <div className="space-y-2 rounded-2xl bg-stone-50 p-4">
              {lines.length ? (
                lines.map((line) => (
                  <div key={line.productId} className="flex items-center justify-between gap-3 text-sm text-stone-700">
                    <span>
                      {line.productName} | {line.qty} × {money(line.unitCost, currencySymbol)}
                    </span>
                    <div className="flex items-center gap-3">
                      <span>{money(line.qty * line.unitCost, currencySymbol)}</span>
                      <Button type="button" variant="ghost" onClick={() => removeLine(line.productId)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-stone-500">No lines added yet. Add one or more products to build the purchase order.</div>
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
              Estimated total: <span className="font-semibold text-stone-950">{money(lineTotal, currencySymbol)}</span>
            </div>

            {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}
            {success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div> : null}

            <Button onClick={createPurchase} disabled={!lines.length || loading}>
              {loading ? 'Saving purchase...' : 'Save purchase'}
            </Button>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-4 text-lg font-black text-stone-900">Purchase history</div>
        <div className="space-y-4">
          {history.length ? (
            history.map((purchase) => {
              const statusActions = getAvailableStatusActions(purchase.status);

              return (
                <div key={purchase.id} className="rounded-2xl border border-stone-200 p-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <div className="font-semibold text-stone-900">{purchase.purchaseNumber}</div>
                      <div className="text-sm text-stone-500">{purchase.supplier.name}</div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Badge tone={purchaseStatusTone(purchase.status)}>{getPurchaseStatusLabel(purchase.status)}</Badge>
                        <Badge tone="blue">{purchase.items.length} line(s)</Badge>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-stone-900">{money(purchase.totalAmount, currencySymbol)}</div>
                      <div className="text-xs text-stone-500">Created {dateTime(purchase.createdAt)}</div>
                      {purchase.receivedAt ? (
                        <div className="text-xs text-stone-500">Last receipt {dateTime(purchase.receivedAt)}</div>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 rounded-2xl bg-stone-50 p-4 text-sm text-stone-700">
                    {purchase.items.map((item) => {
                      const receivedQty = getPurchaseReceivedQty(item);
                      const remainingQty = getPurchaseRemainingQty(item);

                      return (
                        <div key={item.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
                          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                            <div>
                              <div className="font-semibold text-stone-900">{item.productName}</div>
                              <div className="text-xs text-stone-500">
                                Ordered {item.qty} / Received {receivedQty} / Remaining {remainingQty}
                              </div>
                            </div>
                            <div className="text-sm font-semibold text-stone-700">
                              {money(item.lineTotal, currencySymbol)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {purchase.notes ? (
                    <div className="mt-3 text-sm text-stone-500">Notes: {purchase.notes}</div>
                  ) : null}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {statusActions.map((nextStatus) => (
                      <Button
                        key={nextStatus}
                        type="button"
                        variant={nextStatus === 'CANCELLED' ? 'danger' : 'secondary'}
                        onClick={() => updateStatus(purchase.id, nextStatus)}
                        disabled={busyPurchaseId === purchase.id}
                      >
                        {getStatusButtonLabel(nextStatus)}
                      </Button>
                    ))}
                    {isReceivable(purchase.status) ? (
                      <Button
                        type="button"
                        onClick={() => {
                          setReceiptDrafts((current) => ({
                            ...current,
                            [purchase.id]: current[purchase.id] ?? initializeReceiptDraft(purchase)
                          }));
                          setActiveReceiptId((current) => (current === purchase.id ? null : purchase.id));
                        }}
                        disabled={busyPurchaseId === purchase.id}
                      >
                        Receive delivery
                      </Button>
                    ) : null}
                  </div>

                  {activeReceiptId === purchase.id ? (
                    <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <div className="text-sm font-semibold text-stone-900">Receive delivery</div>
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <Input
                          type="date"
                          value={(receiptDrafts[purchase.id] ?? initializeReceiptDraft(purchase)).receivedAt}
                          onChange={(event) =>
                            setReceiptDrafts((current) => ({
                              ...current,
                              [purchase.id]: {
                                ...(current[purchase.id] ?? initializeReceiptDraft(purchase)),
                                receivedAt: event.target.value
                              }
                            }))
                          }
                        />
                        <Input
                          placeholder="Delivery notes"
                          value={(receiptDrafts[purchase.id] ?? initializeReceiptDraft(purchase)).notes}
                          onChange={(event) =>
                            setReceiptDrafts((current) => ({
                              ...current,
                              [purchase.id]: {
                                ...(current[purchase.id] ?? initializeReceiptDraft(purchase)),
                                notes: event.target.value
                              }
                            }))
                          }
                        />
                      </div>
                      <div className="mt-4 space-y-3">
                        {purchase.items.map((item) => (
                          <div key={item.id} className="grid gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 md:grid-cols-[1fr_120px] md:items-center">
                            <div>
                              <div className="font-semibold text-stone-900">{item.productName}</div>
                              <div className="text-xs text-stone-500">
                                Remaining {getPurchaseRemainingQty(item)}
                              </div>
                            </div>
                            <Input
                              type="number"
                              min={0}
                              max={getPurchaseRemainingQty(item)}
                              value={(receiptDrafts[purchase.id] ?? initializeReceiptDraft(purchase)).items[item.id] ?? ''}
                              onChange={(event) =>
                                setReceiptDrafts((current) => ({
                                  ...current,
                                  [purchase.id]: {
                                    ...(current[purchase.id] ?? initializeReceiptDraft(purchase)),
                                    items: {
                                      ...(current[purchase.id] ?? initializeReceiptDraft(purchase)).items,
                                      [item.id]: event.target.value
                                    }
                                  }
                                }))
                              }
                            />
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 flex gap-2">
                        <Button type="button" onClick={() => receivePurchase(purchase)} disabled={busyPurchaseId === purchase.id}>
                          {busyPurchaseId === purchase.id ? 'Saving receipt...' : 'Save receipt'}
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => setActiveReceiptId(null)}>
                          Hide
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-stone-900">Receive history</div>
                        <div className="text-xs text-stone-500">Each delivery updates inventory only for what was actually received.</div>
                      </div>
                      <div className="text-xs text-stone-500">{purchase.receipts?.length ?? 0} receipt(s)</div>
                    </div>
                    <div className="mt-3 space-y-3">
                      {purchase.receipts?.length ? (
                        purchase.receipts.map((receipt) => (
                          <div key={receipt.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
                            <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                              <div>
                                <div className="font-semibold text-stone-900">{dateTime(receipt.receivedAt)}</div>
                                <div className="text-xs text-stone-500">
                                  Received by {receipt.receivedByUser.name ?? receipt.receivedByUser.email}
                                </div>
                              </div>
                              {receipt.notes ? <div className="text-sm text-stone-500">{receipt.notes}</div> : null}
                            </div>
                            <div className="mt-3 space-y-2 text-sm text-stone-600">
                              {receipt.items.map((item) => (
                                <div key={item.id} className="flex justify-between">
                                  <span>{item.product.name}</span>
                                  <span>{item.qtyReceived} received</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-sm text-stone-500">No deliveries recorded yet.</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-sm text-stone-500">No purchases recorded yet.</div>
          )}
        </div>
      </Card>
    </div>
  );
}
