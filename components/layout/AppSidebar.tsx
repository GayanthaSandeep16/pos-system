'use client';

import { ShopRole } from '@prisma/client';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useEffect, useMemo, useState } from 'react';
import type { PermissionKey, PermissionState } from '@/lib/permissions';

type SidebarProps = {
  shopName: string;
  shopType: string;
  role: ShopRole;
  permissions: PermissionState;
  activeShopId: string;
  availableShops: Array<{
    id: string;
    name: string;
    posType: string;
    role: ShopRole;
  }>;
};

type IconName =
  | 'dashboard'
  | 'checkout'
  | 'register'
  | 'sales'
  | 'returns'
  | 'stock-counts'
  | 'products'
  | 'categories'
  | 'customers'
  | 'inventory'
  | 'suppliers'
  | 'purchases'
  | 'reports'
  | 'settings'
  | 'activity'
  | 'staff';

type NavLink = {
  href: string;
  label: string;
  description: string;
  icon: IconName;
  minRole: ShopRole;
  requiredPermission?: PermissionKey;
};

const ROLE_WEIGHT: Record<ShopRole, number> = {
  CASHIER: 1,
  MANAGER: 2,
  ADMIN: 3
};

const sections: Array<{ title: string; links: NavLink[] }> = [
  {
    title: 'Overview',
    links: [
      {
        href: '/dashboard',
        label: 'Dashboard',
        description: 'Live business pulse and attention points.',
        icon: 'dashboard',
        minRole: 'CASHIER'
      },
      {
        href: '/sales',
        label: 'Sales',
        description: 'Review completed transactions and receipts.',
        icon: 'sales',
        minRole: 'CASHIER'
      },
      {
        href: '/returns',
        label: 'Returns',
        description: 'Track voids, refunds, exchanges, and approvals.',
        icon: 'returns',
        minRole: 'CASHIER'
      },
      {
        href: '/stock-counts',
        label: 'Stock counts',
        description: 'Run formal stock takes and post approved variances.',
        icon: 'stock-counts',
        minRole: 'CASHIER'
      }
    ]
  },
  {
    title: 'Operations',
    links: [
      {
        href: '/checkout',
        label: 'Checkout',
        description: 'Start a sale and issue receipts quickly.',
        icon: 'checkout',
        minRole: 'CASHIER'
      },
      {
        href: '/parked-sales',
        label: 'Quotes',
        description: 'Hold contractor quotes and manage saved work orders.',
        icon: 'sales',
        minRole: 'CASHIER'
      },
      {
        href: '/register/open',
        label: 'Open register',
        description: 'Start a drawer session with the opening cash float.',
        icon: 'register',
        minRole: 'CASHIER'
      },
      {
        href: '/register/close',
        label: 'Close register',
        description: 'Count cash, compare totals, and close active drawers.',
        icon: 'register',
        minRole: 'CASHIER'
      },
      {
        href: '/register/history',
        label: 'Register history',
        description: 'Review past drawer sessions and variances.',
        icon: 'register',
        minRole: 'CASHIER'
      },
      {
        href: '/inventory',
        label: 'Inventory',
        description: 'Track stock levels and adjustments.',
        icon: 'inventory',
        minRole: 'MANAGER',
        requiredPermission: 'ADJUST_INVENTORY'
      },
      {
        href: '/purchases',
        label: 'Purchases',
        description: 'Handle supplier orders and receiving.',
        icon: 'purchases',
        minRole: 'MANAGER'
      },
      {
        href: '/activity',
        label: 'Activity',
        description: 'Review the operational audit trail.',
        icon: 'activity',
        minRole: 'MANAGER'
      },
      {
        href: '/staff',
        label: 'Staff',
        description: 'Manage employees, roles, and access.',
        icon: 'staff',
        minRole: 'ADMIN',
        requiredPermission: 'MANAGE_STAFF'
      }
    ]
  },
  {
    title: 'Catalog',
    links: [
      {
        href: '/products',
        label: 'Products',
        description: 'Manage sellable items and pricing.',
        icon: 'products',
        minRole: 'MANAGER'
      },
      {
        href: '/categories',
        label: 'Categories',
        description: 'Keep the catalog organized cleanly.',
        icon: 'categories',
        minRole: 'MANAGER'
      },
      {
        href: '/customers',
        label: 'Customers',
        description: 'Track customer history and open receivables.',
        icon: 'customers',
        minRole: 'MANAGER'
      },
      {
        href: '/suppliers',
        label: 'Suppliers',
        description: 'Maintain vendor relationships and details.',
        icon: 'suppliers',
        minRole: 'MANAGER'
      }
    ]
  },
  {
    title: 'Workspace',
    links: [
      {
        href: '/reports',
        label: 'Reports',
        description: 'Owner reporting for sales, stock, profit, and cashier controls.',
        icon: 'reports',
        minRole: 'ADMIN',
        requiredPermission: 'VIEW_REPORTS'
      },
      {
        href: '/settings',
        label: 'Settings',
        description: 'Shop rules, tax, receipts, and defaults.',
        icon: 'settings',
        minRole: 'MANAGER'
      }
    ]
  }
];

function formatShopType(shopType: string) {
  return shopType
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function SidebarIcon({ name, active = false }: { name: IconName; active?: boolean }) {
  const common = 'h-[18px] w-[18px]';
  const color = active ? 'text-emerald-700' : 'text-stone-500';

  switch (name) {
    case 'dashboard':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M4 13h7V4H4z" />
          <path d="M13 20h7v-9h-7z" />
          <path d="M13 11h7V4h-7z" />
          <path d="M4 20h7v-5H4z" />
        </svg>
      );
    case 'checkout':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M6 4h12l1 5H5z" />
          <path d="M7 9v10h10V9" />
          <path d="M10 13h4" />
        </svg>
      );
    case 'register':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v9A2.5 2.5 0 0 1 16.5 19h-9A2.5 2.5 0 0 1 5 16.5z" />
          <path d="M5 10h14" />
          <path d="M9 14h6" />
        </svg>
      );
    case 'sales':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M7 4h10v16H7z" />
          <path d="M10 8h4" />
          <path d="M10 12h4" />
          <path d="M10 16h2" />
        </svg>
      );
    case 'returns':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M9 7H5v4" />
          <path d="M5 11a7 7 0 1 0 2-4.9" />
          <path d="M15 9h3" />
          <path d="M15 13h2" />
        </svg>
      );
    case 'stock-counts':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M7 4h10" />
          <path d="M6 6.5A2.5 2.5 0 0 1 8.5 4h7A2.5 2.5 0 0 1 18 6.5v11A2.5 2.5 0 0 1 15.5 20h-7A2.5 2.5 0 0 1 6 17.5z" />
          <path d="m9 11 1.8 1.8L15 8.5" />
          <path d="M9 16h6" />
        </svg>
      );
    case 'products':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" />
          <path d="m12 12 8-4.5" />
          <path d="m12 12-8-4.5" />
          <path d="M12 12v9" />
        </svg>
      );
    case 'categories':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M4 7h7v5H4z" />
          <path d="M13 7h7v5h-7z" />
          <path d="M4 14h7v5H4z" />
          <path d="M13 14h7v5h-7z" />
        </svg>
      );
    case 'customers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M5 19v-1a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v1" />
          <path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
          <path d="M19 8h2" />
          <path d="M20 7v2" />
        </svg>
      );
    case 'inventory':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M4 7h16" />
          <path d="M7 7V4h10v3" />
          <path d="M5 7h14v12H5z" />
          <path d="M9 12h6" />
        </svg>
      );
    case 'suppliers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M4 18v-5a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v5" />
          <path d="M12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
        </svg>
      );
    case 'purchases':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M7 7h10" />
          <path d="M7 12h10" />
          <path d="M7 17h6" />
          <path d="M5 4h14v16H5z" />
        </svg>
      );
    case 'reports':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M5 19V5" />
          <path d="M19 19H5" />
          <path d="m8 15 3-4 3 2 3-5" />
        </svg>
      );
    case 'activity':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M4 12h4l2-4 4 8 2-4h4" />
          <path d="M4 5h16v14H4z" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M12 8.5A3.5 3.5 0 1 0 12 15.5A3.5 3.5 0 1 0 12 8.5Z" />
          <path d="M19.4 15a1 1 0 0 0 .2 1.1l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.1-.2 1 1 0 0 0-.6.9V20a2 2 0 0 1-4 0v-.2a1 1 0 0 0-.6-.9 1 1 0 0 0-1.1.2l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1 1 0 0 0 .2-1.1 1 1 0 0 0-.9-.6H4a2 2 0 0 1 0-4h.2a1 1 0 0 0 .9-.6 1 1 0 0 0-.2-1.1l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1 1 0 0 0 1.1.2 1 1 0 0 0 .6-.9V4a2 2 0 0 1 4 0v.2a1 1 0 0 0 .6.9 1 1 0 0 0 1.1-.2l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1 1 0 0 0-.2 1.1 1 1 0 0 0 .9.6H20a2 2 0 0 1 0 4h-.2a1 1 0 0 0-.4 1.9" />
        </svg>
      );
    case 'staff':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`${common} ${color}`}>
          <path d="M7 19v-1a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1" />
          <path d="M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
          <path d="M4 19v-.5A3.5 3.5 0 0 1 7.5 15" />
          <path d="M20 19v-.5A3.5 3.5 0 0 0 16.5 15" />
        </svg>
      );
  }
}

export default function AppSidebar({
  shopName,
  shopType,
  role,
  permissions,
  activeShopId,
  availableShops
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Collapse whenever the user clicks anywhere outside the sidebar (main content, any page).
  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (!window.matchMedia('(min-width: 1024px)').matches) return; // mobile drawer shares this state
      // composedPath survives React swapping out the clicked node (e.g. the toggle button).
      if (!event.composedPath().some((el) => el instanceof HTMLElement && el.tagName === 'ASIDE')) setIsCollapsed(true);
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);
  const [switchingShop, setSwitchingShop] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [hoverTooltip, setHoverTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const shopTypeLabel = formatShopType(shopType);

  const visibleSections = useMemo(
    () =>
      sections
        .map((section) => ({
          ...section,
          links: section.links.filter(
            (link) =>
              ROLE_WEIGHT[role] >= ROLE_WEIGHT[link.minRole] &&
              (!link.requiredPermission || permissions[link.requiredPermission])
          )
        }))
        .filter((section) => section.links.length > 0),
    [permissions, role]
  );

  const activeLink = visibleSections
    .flatMap((section) => section.links)
    .find((link) => pathname === link.href || pathname.startsWith(`${link.href}/`));

  async function switchShop(nextShopId: string) {
    if (!nextShopId || nextShopId === activeShopId) {
      return;
    }

    setSwitchError('');
    setSwitchingShop(true);

    const response = await fetch('/api/user-shops/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopId: nextShopId })
    });

    const data = await response.json().catch(() => ({ error: 'Unable to switch branches right now.' }));

    if (!response.ok) {
      setSwitchError(data.error ?? 'Unable to switch branches right now.');
      setSwitchingShop(false);
      return;
    }

    router.refresh();
    setSwitchingShop(false);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="shrink-0 px-4 pb-4 pt-5">
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
          {/* Logo mark */}
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-[0_8px_18px_-8px_rgba(5,150,105,0.6)]">
            <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5">
              <path d="M4 4.5L9.2 15.5L10 13.2L5.8 4.5H4Z" fill="white" />
              <path d="M16 4.5L10.8 15.5L10 13.2L14.2 4.5H16Z" fill="rgba(255,255,255,0.55)" />
            </svg>
          </div>

          {!isCollapsed ? (
            <>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[15px] font-black tracking-tight text-stone-950">Wevontis</span>
                  <span className="rounded bg-emerald-600 px-[5px] py-px text-[9px] font-bold uppercase tracking-widest text-white">
                    POS
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[12px] font-medium text-stone-500">{shopName}</div>
              </div>
              <button
                type="button"
                onClick={() => setIsCollapsed((v) => !v)}
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 lg:inline-flex"
                aria-label="Collapse sidebar"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-[14px] w-[14px]">
                  <path d="m15 6-6 6 6 6" />
                </svg>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setIsCollapsed((v) => !v)}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 lg:inline-flex"
              aria-label="Expand sidebar"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-[14px] w-[14px]">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          )}
        </div>

        {!isCollapsed ? (
          <>
            <div className="mt-3 flex items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                {shopTypeLabel}
              </span>
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 ring-1 ring-inset ring-emerald-200/70">
                {role}
              </span>
            </div>
            {availableShops.length > 1 ? (
              <div className="mt-3">
                <select
                  className="h-9 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-700 outline-none transition hover:border-stone-300 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                  value={activeShopId}
                  onChange={(event) => void switchShop(event.target.value)}
                  disabled={switchingShop}
                >
                  {availableShops.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name} ({entry.role})
                    </option>
                  ))}
                </select>
                {switchError ? <div className="mt-1.5 text-[11px] text-red-500">{switchError}</div> : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Divider */}
      <div className="mx-4 shrink-0 border-t border-stone-100" />

      {/* Nav */}
      <nav className="scrollbar-hide min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-3">
        <div className="space-y-4">
          {visibleSections.map((section) => (
            <div key={section.title}>
              {!isCollapsed ? (
                <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-400">
                  {section.title}
                </div>
              ) : null}

              <div className="space-y-0.5">
                {section.links.map((link) => {
                  const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setIsMobileOpen(false)}
                      onMouseEnter={(event) => {
                        if (!isCollapsed) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        setHoverTooltip({ label: link.label, top: rect.top + rect.height / 2, left: rect.right + 12 });
                      }}
                      onMouseLeave={() => setHoverTooltip(null)}
                      className={`group relative flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] font-medium transition duration-150 ${
                        active
                          ? 'bg-emerald-50 text-stone-900 ring-1 ring-inset ring-emerald-200/70'
                          : 'text-stone-600 hover:bg-stone-100/70 hover:text-stone-900'
                      } ${isCollapsed ? 'justify-center' : ''}`}
                    >
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                          active
                            ? 'bg-white shadow-sm ring-1 ring-inset ring-stone-100'
                            : 'group-hover:bg-white/70'
                        }`}
                      >
                        <SidebarIcon name={link.icon} active={active} />
                      </div>

                      {!isCollapsed ? <span className="min-w-0 flex-1 truncate">{link.label}</span> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </nav>

      {/* Footer */}
      <div className="shrink-0 border-t border-stone-100 px-3 py-3">
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/login' })}
          aria-label="Sign out"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-[13px] font-medium text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-4 w-4 shrink-0 text-stone-400"
          >
            <path d="M15 3h4v18h-4" />
            <path d="m10 17 5-5-5-5" />
            <path d="M15 12H5" />
          </svg>
          {!isCollapsed ? <span>Sign out</span> : null}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="border-b border-stone-100 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-[0_6px_14px_-6px_rgba(5,150,105,0.55)]">
              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
                <path d="M4 4.5L9.2 15.5L10 13.2L5.8 4.5H4Z" fill="white" />
                <path d="M16 4.5L10.8 15.5L10 13.2L14.2 4.5H16Z" fill="rgba(255,255,255,0.55)" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] font-black tracking-tight text-stone-950">Wevontis</span>
                <span className="rounded bg-emerald-600 px-[5px] py-px text-[8px] font-bold uppercase tracking-widest text-white">
                  POS
                </span>
              </div>
              <div className="truncate text-[11px] font-medium text-stone-500">{shopName}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsCollapsed(false);
              setIsMobileOpen(true);
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700"
            aria-label="Open sidebar"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
              <path d="M4 7h16" />
              <path d="M4 12h16" />
              <path d="M4 17h16" />
            </svg>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isMobileOpen ? (
          <motion.div
            className="fixed inset-0 z-50 bg-stone-950/45 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsMobileOpen(false)}
          >
            <motion.aside
              className="h-full w-[88vw] max-w-sm border-r border-stone-100 bg-white shadow-[8px_0_32px_-8px_rgba(28,25,23,0.12)]"
              initial={{ x: -28, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 240, damping: 28 }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex h-full flex-col">{sidebarContent}</div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <aside
        className={`hidden border-r border-stone-100 bg-white/95 backdrop-blur lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-screen lg:shrink-0 lg:transition-[width] lg:duration-300 ${
          isCollapsed ? 'lg:w-20' : 'lg:w-[272px]'
        }`}
      >
        <div className="flex h-full w-full flex-col">{sidebarContent}</div>
      </aside>

      {isCollapsed && hoverTooltip ? (
        <div
          className="pointer-events-none fixed z-50 flex -translate-y-1/2 items-center"
          style={{ top: hoverTooltip.top, left: hoverTooltip.left }}
        >
          <div className="absolute -left-[5px] top-1/2 h-0 w-0 -translate-y-1/2 border-y-[5px] border-r-[6px] border-y-transparent border-r-stone-900" />
          <div className="whitespace-nowrap rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg">
            {hoverTooltip.label}
          </div>
        </div>
      ) : null}
    </>
  );
}
