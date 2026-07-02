export const SHOP_TYPE_OPTIONS = [
  {
    value: 'HARDWARE',
    label: 'Hardware',
    description: 'Straightforward stock controls for durable-goods workflows.'
  },
  {
    value: 'BUILDING_MATERIALS',
    label: 'Building Materials',
    description: 'Stock management for construction and building supplies.'
  },
  {
    value: 'GENERAL_RETAIL',
    label: 'General Retail',
    description: 'Simple stock controls for everyday retail.'
  }
] as const;

export type SupportedShopType = (typeof SHOP_TYPE_OPTIONS)[number]['value'];

type StarterProduct = {
  name: string;
  categoryName: string;
  sku: string;
  barcode: string;
  cost: number;
  price: number;
  stockQty: number;
  reorderPoint: number;
};

type ShopTypeDefaults = {
  lowStockThreshold: number;
  starterCategories: string[];
  starterSuppliers: Array<{
    name: string;
    contactName: string;
    phone: string;
  }>;
  starterProducts: StarterProduct[];
  hints: string[];
};

export const INVENTORY_REASON_PRESETS = [
  { code: 'DAMAGED', label: 'Damaged' },
  { code: 'EXPIRED', label: 'Expired' },
  { code: 'LOST', label: 'Lost' },
  { code: 'SHRINKAGE', label: 'Shrinkage' },
  { code: 'OPENING_BALANCE_CORRECTION', label: 'Opening balance correction' },
  { code: 'SUPPLIER_RETURN', label: 'Supplier return' },
  { code: 'INTERNAL_USE', label: 'Internal use' }
] as const;

const SHOP_TYPE_DEFAULTS: Record<SupportedShopType, ShopTypeDefaults> = {
  HARDWARE: {
    lowStockThreshold: 5,
    starterCategories: ['Fasteners', 'Hand Tools', 'Electrical'],
    starterSuppliers: [{ name: 'Hardware Trade Supplier', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Steel Hammer 16oz',
        categoryName: 'Hand Tools',
        sku: 'HDW-001',
        barcode: '',
        cost: 180,
        price: 320,
        stockQty: 8,
        reorderPoint: 2
      }
    ],
    hints: [
      'Stock corrections stay simple — use reason codes to document why stock changed.'
    ]
  },
  BUILDING_MATERIALS: {
    lowStockThreshold: 5,
    starterCategories: ['Cement & Aggregates', 'Steel & Metals', 'Timber'],
    starterSuppliers: [{ name: 'Building Materials Supplier', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Portland Cement 50kg',
        categoryName: 'Cement & Aggregates',
        sku: 'BLD-001',
        barcode: '',
        cost: 240,
        price: 320,
        stockQty: 20,
        reorderPoint: 5
      }
    ],
    hints: [
      'Use purchase orders to track bulk material deliveries and update costs accurately.'
    ]
  },
  GENERAL_RETAIL: {
    lowStockThreshold: 5,
    starterCategories: ['General Merchandise', 'Household', 'Accessories'],
    starterSuppliers: [{ name: 'Main Trade Supplier', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Everyday Tote Bag',
        categoryName: 'Accessories',
        sku: 'RET-001',
        barcode: '',
        cost: 80,
        price: 149,
        stockQty: 18,
        reorderPoint: 4
      }
    ],
    hints: [
      'Reason-coded adjustments help explain losses, damage, and internal use clearly.'
    ]
  }
};

const LEGACY_SHOP_TYPE_MAP: Record<string, SupportedShopType> = {
  RETAIL: 'GENERAL_RETAIL',
  COFFEE: 'GENERAL_RETAIL',
  FOOD: 'GENERAL_RETAIL',
  SERVICES: 'GENERAL_RETAIL',
  GROCERY_CONVENIENCE: 'GENERAL_RETAIL',
  PHARMACY: 'GENERAL_RETAIL',
  FOOD_BEVERAGE: 'GENERAL_RETAIL',
  COSMETICS_BEAUTY: 'GENERAL_RETAIL',
  MEDICAL_SUPPLIES: 'GENERAL_RETAIL'
};

export function normalizeShopType(shopType: string): SupportedShopType {
  if (shopType in SHOP_TYPE_DEFAULTS) {
    return shopType as SupportedShopType;
  }

  return LEGACY_SHOP_TYPE_MAP[shopType] ?? 'GENERAL_RETAIL';
}

export function getShopTypeDefaults(shopType: string) {
  return SHOP_TYPE_DEFAULTS[normalizeShopType(shopType)];
}
