import AppHeader from '@/components/layout/AppHeader';
import CustomerDirectoryManager from '@/components/customers/CustomerDirectoryManager';
import type { CustomerRecord } from '@/components/customers/CustomerDirectoryManager';
import { requirePageRole } from '@/lib/authz';
import { customerListSelect, getCustomerAggregateStats } from '@/lib/customer-operations';
import { serializeCustomer } from '@/lib/customers';
import { prisma } from '@/lib/prisma';

export default async function CustomersPage() {
  const { shopId } = await requirePageRole('MANAGER');
  const [customers, statsMap, settings] = await Promise.all([
    prisma.customer.findMany({
      where: { shopId },
      select: customerListSelect,
      orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }]
    }),
    getCustomerAggregateStats(prisma, shopId),
    prisma.shopSetting.findUnique({ where: { shopId } })
  ]);

  const customerRecords: CustomerRecord[] = customers.map((customer) => {
    const stats = statsMap.get(customer.id);
    return {
      ...serializeCustomer(customer),
      totalSpend: stats?.totalSpend ?? 0,
      purchaseCount: stats?.purchaseCount ?? 0,
      lastPurchaseAt: stats?.lastPurchaseAt ? stats.lastPurchaseAt.toISOString() : null,
      receivableBalance: stats?.receivableBalance ?? 0
    };
  });

  return (
    <div className="space-y-6">
      <AppHeader
        title="Customers"
        subtitle="Manage customer records, purchase history, and open receivables from one operational workspace."
      />
      <CustomerDirectoryManager customers={customerRecords} currencySymbol={settings?.currencySymbol ?? 'PHP '} />
    </div>
  );
}
