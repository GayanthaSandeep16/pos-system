import AppHeader from '@/components/layout/AppHeader';
import SupplierManager from '@/components/suppliers/SupplierManager';
import SupplierReturnManager from '@/components/suppliers/SupplierReturnManager';
import type { Supplier as SupplierView } from '@/components/suppliers/SupplierManager';
import type { SupplierReturn as SupplierReturnView } from '@/components/suppliers/SupplierReturnManager';
import { requirePageRole } from '@/lib/authz';
import { prisma } from '@/lib/prisma';
import { supplierReturnDetailInclude } from '@/lib/supplier-return-operations';
import { serializeSupplierReturn } from '@/lib/supplier-returns';

export default async function SuppliersPage() {
  const { shopId } = await requirePageRole('MANAGER');
  const [suppliers, products, supplierReturns, settings] = await Promise.all([
    prisma.supplier.findMany({
      where: { shopId },
      include: {
        _count: { select: { purchases: true } }
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }]
    }),
    prisma.product.findMany({
      where: { shopId, isActive: true },
      select: {
        id: true,
        name: true,
        cost: true,
        stockQty: true,
        isActive: true
      },
      orderBy: { name: 'asc' }
    }),
    prisma.supplierReturn.findMany({
      where: { shopId },
      include: supplierReturnDetailInclude,
      orderBy: [{ createdAt: 'desc' }]
    }),
    prisma.shopSetting.findUnique({ where: { shopId } })
  ]);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Suppliers"
        subtitle="Keep supplier contacts and purchase history visible from one practical operations screen."
      />
      <SupplierReturnManager
        suppliers={suppliers.map((supplier) => ({
          id: supplier.id,
          name: supplier.name,
          isActive: supplier.isActive
        }))}
        products={products.map((product) => ({
          ...product,
          cost: product.cost.toString(),
          stockQty: Number(product.stockQty)
        }))}
        supplierReturns={supplierReturns.map((supplierReturn) => serializeSupplierReturn(supplierReturn) as unknown as SupplierReturnView)}
        currencySymbol={settings?.currencySymbol ?? 'PHP '}
      />
      <SupplierManager
        initialSuppliers={suppliers as unknown as SupplierView[]}
        currencySymbol={settings?.currencySymbol ?? 'PHP '}
      />
    </div>
  );
}
