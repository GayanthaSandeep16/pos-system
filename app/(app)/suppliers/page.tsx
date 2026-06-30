import AppHeader from '@/components/layout/AppHeader';
import SupplierManager from '@/components/suppliers/SupplierManager';
import type { Supplier as SupplierView } from '@/components/suppliers/SupplierManager';
import { requirePageRole } from '@/lib/authz';
import { prisma } from '@/lib/prisma';

export default async function SuppliersPage() {
  const { shopId } = await requirePageRole('MANAGER');
  const [suppliers, settings] = await Promise.all([
    prisma.supplier.findMany({
      where: { shopId },
      include: {
        _count: { select: { purchases: true } }
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }]
    }),
    prisma.shopSetting.findUnique({ where: { shopId } })
  ]);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Suppliers"
        subtitle="Keep supplier contacts and purchase history visible from one practical operations screen."
      />
      <SupplierManager
        initialSuppliers={suppliers as unknown as SupplierView[]}
        currencySymbol={settings?.currencySymbol ?? 'PHP '}
      />
    </div>
  );
}
