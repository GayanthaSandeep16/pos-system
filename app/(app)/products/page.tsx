import AppHeader from '@/components/layout/AppHeader';
import ProductManager from '@/components/products/ProductManager';
import { getActiveShopContext } from '@/lib/auth/get-active-shop';
import { prisma } from '@/lib/prisma';
import { redirect } from 'next/navigation';

export default async function ProductsPage() {
  const { shopId, permissions } = await getActiveShopContext();
  const canEditProducts = permissions.EDIT_PRODUCTS;
  const canViewPurchaseCosts = permissions.VIEW_PURCHASE_COSTS || permissions.EDIT_PRODUCTS;

  if (!canEditProducts && !canViewPurchaseCosts) {
    redirect('/dashboard');
  }

  const [products, categories, settings] = await Promise.all([
    prisma.product.findMany({
      where: { shopId },
      include: {
        category: true,
        images: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
        },
        priceHistory: {
          include: {
            changedByUser: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          },
          orderBy: { effectiveDate: 'desc' },
          take: 5
        },
        costHistory: {
          include: {
            changedByUser: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          },
          orderBy: { effectiveDate: 'desc' },
          take: 5
        }
      },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }]
    }),
    prisma.category.findMany({
      where: { shopId },
      orderBy: { name: 'asc' }
    }),
    prisma.shopSetting.findUnique({ where: { shopId } })
  ]);

  return (
    <div className="space-y-6">
      <AppHeader
        title="Products"
        subtitle="Maintain products, pricing, archive status, and reorder behavior without bypassing stock controls."
      />
      <ProductManager
        initialProducts={products.map((product) => ({
          ...product,
          cost: canViewPurchaseCosts ? product.cost.toString() : '0',
          price: product.price.toString(),
          images: product.images.map((image) => ({
            ...image,
            createdAt: image.createdAt.toISOString()
          })),
          priceHistory: product.priceHistory.map((entry) => ({
            ...entry,
            previousPrice: entry.previousPrice.toString(),
            newPrice: entry.newPrice.toString(),
            effectiveDate: entry.effectiveDate.toISOString(),
            createdAt: entry.createdAt.toISOString()
          })),
          costHistory: product.costHistory.map((entry) => ({
            ...entry,
            previousCost: canViewPurchaseCosts ? entry.previousCost.toString() : '0',
            newCost: canViewPurchaseCosts ? entry.newCost.toString() : '0',
            effectiveDate: entry.effectiveDate.toISOString(),
            createdAt: entry.createdAt.toISOString()
          })),
          stockQty: Number(product.stockQty),
          reorderPoint: Number(product.reorderPoint)
        }))}
        categories={categories}
        canEditProducts={canEditProducts}
        canViewPurchaseCosts={canViewPurchaseCosts}
        currencySymbol={settings?.currencySymbol ?? '₱'}
        lowStockThreshold={settings?.lowStockThreshold ?? 5}
      />
    </div>
  );
}
