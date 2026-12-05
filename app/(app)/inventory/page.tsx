import Link from 'next/link';
import AppHeader from '@/components/layout/AppHeader';
import InventoryManager from '@/components/inventory/InventoryManager';
import Button from '@/components/ui/Button';
import { requirePagePermission } from '@/lib/authz';
import { ensureInventoryReasons } from '@/lib/inventory-reasons';
import { prisma } from '@/lib/prisma';

export default async function InventoryPage() {
  const { shopId } = await requirePagePermission('ADJUST_INVENTORY');
  const reasons = await ensureInventoryReasons(shopId);

  const [settings, products, movements] = await Promise.all([
    prisma.shopSetting.findUnique({ where: { shopId } }),
    prisma.product.findMany({
      where: { shopId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }]
    }),
    prisma.inventoryMovement.findMany({
      where: { shopId },
      include: {
        product: true,
        reason: true
      },
      orderBy: { createdAt: 'desc' },
      take: 80
    })
  ]);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Inventory"
        subtitle="Review stock health, use counts, and supplier returns for normal workflows, and reserve stock corrections for exceptional write-offs or opening-balance fixes."
        actions={
          <>
            <Link href="/stock-counts">
              <Button type="button" variant="secondary">
                Open stock counts
              </Button>
            </Link>
            <Link href="/api/inventory/export">
              <Button type="button" variant="secondary">
                Export inventory CSV
              </Button>
            </Link>
          </>
        }
      />

      <InventoryManager
        products={products.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.sku,
          barcode: product.barcode,
          stockQty: Number(product.stockQty),
          reorderPoint: Number(product.reorderPoint),
          isActive: product.isActive
        }))}
        reasons={reasons.map((reason) => ({
          id: reason.id,
          code: reason.code,
          label: reason.label
        }))}
        movements={movements.map((movement) => ({
          id: movement.id,
          type: movement.type,
          qtyChange: Number(movement.qtyChange),
          referenceId: movement.referenceId,
          notes: movement.notes,
          reasonLabel: movement.reason?.label ?? null,
          reasonCode: movement.reason?.code ?? null,
          createdAt: movement.createdAt.toISOString(),
          product: {
            id: movement.product.id,
            name: movement.product.name,
            sku: movement.product.sku,
            barcode: movement.product.barcode
          }
        }))}
        lowStockThreshold={settings?.lowStockThreshold ?? 5}
      />
    </div>
  );
}
