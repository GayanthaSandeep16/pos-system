'use client';

import { useState } from 'react';
import AdjustmentForm from '@/components/inventory/AdjustmentForm';
import InventoryMovementTable from '@/components/inventory/InventoryMovementTable';
import Card from '@/components/ui/Card';

type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  stockQty: number;
  reorderPoint: number;
  isActive: boolean;
};

type InventoryReason = {
  id: string;
  code: string;
  label: string;
};

type Movement = {
  id: string;
  type: string;
  qtyChange: number;
  referenceId: string | null;
  notes: string | null;
  reasonLabel: string | null;
  reasonCode: string | null;
  createdAt: string;
  product: {
    id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
  };
};

export default function InventoryManager({
  products,
  reasons,
  movements,
  lowStockThreshold
}: {
  products: Product[];
  reasons: InventoryReason[];
  movements: Movement[];
  lowStockThreshold: number;
}) {
  const [isAdjustOpen, setIsAdjustOpen] = useState(false);

  return (
    <div className="space-y-6">
      <Card className="!p-0 overflow-hidden">
        <button
          type="button"
          onClick={() => setIsAdjustOpen((current) => !current)}
          aria-expanded={isAdjustOpen}
          className="flex w-full items-center justify-between gap-3 p-6 text-left sm:p-7"
        >
          <h2 id="adjust-stock" className="text-xl font-black text-stone-900">Stock corrections and write-offs</h2>
          <svg
            viewBox="0 0 20 20"
            fill="none"
            className={`h-5 w-5 flex-none text-stone-500 transition-transform duration-200 ${isAdjustOpen ? 'rotate-180' : ''}`}
          >
            <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${isAdjustOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="overflow-hidden">
            <div className="px-6 pb-6 sm:px-7 sm:pb-7">
              <p className="text-sm text-stone-500">
                Use this screen only for exceptional corrections. Stock counts, supplier returns, and customer return restocks remain the preferred business workflows whenever they apply.
              </p>
              <div className="mt-6">
                <AdjustmentForm products={products} reasons={reasons} />
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="text-xl font-black text-stone-900">Inventory movement history</h2>
        <p className="mt-2 text-sm text-stone-500">
          Track purchases, sales, stock count variances, supplier returns, and reason-coded stock corrections with low-stock context.
        </p>
        <div className="mt-6">
          <InventoryMovementTable movements={movements} lowStockThreshold={lowStockThreshold} />
        </div>
      </Card>
    </div>
  );
}
