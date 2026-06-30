export const SHOP_TYPE_OPTIONS = [
  {
    value: 'GENERAL_RETAIL',
    label: 'General Retail',
    description: 'Simple stock controls for everyday retail.'
  },
  {
    value: 'GROCERY_CONVENIENCE',
    label: 'Grocery / Convenience',
    description: 'Fast-moving shelf items with straightforward stock management.'
  },
  {
    value: 'PHARMACY',
    label: 'Pharmacy',
    description: 'Inventory management for health and pharmaceutical products.'
  },
  {
    value: 'FOOD_BEVERAGE',
    label: 'Food / Beverage',
    description: 'Stock management for consumables and prepared goods.'
  },
  {
    value: 'COSMETICS_BEAUTY',
    label: 'Cosmetics / Beauty',
    description: 'Inventory controls for beauty and personal care products.'
  },
  {
    value: 'MEDICAL_SUPPLIES',
    label: 'Medical Supplies',
    description: 'Stock management for clinical and medical consumables.'
  },
  {
    value: 'HARDWARE',
    label: 'Hardware',
    description: 'Straightforward stock controls for durable-goods workflows.'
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
  },
  GROCERY_CONVENIENCE: {
    lowStockThreshold: 10,
    starterCategories: ['Beverages', 'Snacks', 'Pantry'],
    starterSuppliers: [{ name: 'Neighborhood Distributor', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Mineral Water 500ml',
        categoryName: 'Beverages',
        sku: 'GRC-001',
        barcode: '',
        cost: 10,
        price: 18,
        stockQty: 24,
        reorderPoint: 6
      }
    ],
    hints: [
      'Low-stock alerts help surface items that need restocking before they run out.'
    ]
  },
  PHARMACY: {
    lowStockThreshold: 8,
    starterCategories: ['Medicines', 'Supplements', 'Personal Care'],
    starterSuppliers: [{ name: 'Pharma Distributor', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Paracetamol 500mg',
        categoryName: 'Medicines',
        sku: 'PHA-001',
        barcode: '',
        cost: 35,
        price: 58,
        stockQty: 20,
        reorderPoint: 5
      }
    ],
    hints: [
      'Keep reorder points high enough to avoid running out of critical health products.'
    ]
  },
  FOOD_BEVERAGE: {
    lowStockThreshold: 8,
    starterCategories: ['Beverages', 'Food', 'Desserts'],
    starterSuppliers: [{ name: 'Main Food Supplier', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Cold Brew Bottle',
        categoryName: 'Beverages',
        sku: 'FDB-001',
        barcode: '',
        cost: 55,
        price: 120,
        stockQty: 12,
        reorderPoint: 4
      }
    ],
    hints: [
      'Set reorder points on fast-moving items to keep stock replenishment timely.'
    ]
  },
  COSMETICS_BEAUTY: {
    lowStockThreshold: 6,
    starterCategories: ['Skincare', 'Makeup', 'Hair Care'],
    starterSuppliers: [{ name: 'Beauty Supply Partner', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Hydrating Facial Cleanser',
        categoryName: 'Skincare',
        sku: 'COS-001',
        barcode: '',
        cost: 120,
        price: 240,
        stockQty: 10,
        reorderPoint: 3
      }
    ],
    hints: [
      'Use purchase orders to track restocks and maintain accurate supplier history.'
    ]
  },
  MEDICAL_SUPPLIES: {
    lowStockThreshold: 8,
    starterCategories: ['Consumables', 'Diagnostics', 'Protective Equipment'],
    starterSuppliers: [{ name: 'Clinical Supply Partner', contactName: '', phone: '' }],
    starterProducts: [
      {
        name: 'Sterile Gauze Pads',
        categoryName: 'Consumables',
        sku: 'MED-001',
        barcode: '',
        cost: 65,
        price: 110,
        stockQty: 15,
        reorderPoint: 4
      }
    ],
    hints: [
      'Reason-coded adjustments help track write-offs and waste for regulated supplies.'
    ]
  },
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
  }
};

const LEGACY_SHOP_TYPE_MAP: Record<string, SupportedShopType> = {
  RETAIL: 'GENERAL_RETAIL',
  COFFEE: 'FOOD_BEVERAGE',
  FOOD: 'FOOD_BEVERAGE',
  BUILDING_MATERIALS: 'HARDWARE',
  SERVICES: 'GENERAL_RETAIL'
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
