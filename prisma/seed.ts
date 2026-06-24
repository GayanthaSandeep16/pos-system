import {
  PayableStatus,
  CashSessionStatus,
  CustomerCreditStatus,
  CustomerLoyaltyLedgerType,
  CustomerType,
  DocumentSequenceType,
  PrismaClient,
  PurchaseStatus,
  SupplierCreditMemoStatus,
  SupplierReturnDisposition,
  SupplierReturnReason,
  SupplierReturnStatus,
  ShopRole,
  ShopType,
  WorkerJobType
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { INVENTORY_REASON_PRESETS } from '../lib/shop-config';
import { DEFAULT_UNITS_OF_MEASURE } from '../lib/uom';

const prisma = new PrismaClient();

function createSeedImageDataUrl(label: string, accent: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><rect width="640" height="640" fill="#f5f5f4"/><rect x="48" y="48" width="544" height="544" rx="42" fill="${accent}"/><text x="320" y="290" text-anchor="middle" font-family="Arial, sans-serif" font-size="44" font-weight="700" fill="#ffffff">${label}</text><text x="320" y="360" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" fill="#fff7ed">ProBuild Hardware</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

async function main() {
  const passwordHash = await bcrypt.hash('password123', 12);

  const owner = await prisma.user.upsert({
    where: { email: 'owner@vertexpos.local' },
    update: {
      emailVerifiedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      forcePasswordReset: false
    },
    create: {
      email: 'owner@vertexpos.local',
      name: 'Store Owner',
      passwordHash,
      emailVerifiedAt: new Date()
    }
  });

  const manager = await prisma.user.upsert({
    where: { email: 'manager@vertexpos.local' },
    update: {
      emailVerifiedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      forcePasswordReset: false
    },
    create: {
      email: 'manager@vertexpos.local',
      name: 'Store Manager',
      passwordHash,
      emailVerifiedAt: new Date()
    }
  });

  const cashier = await prisma.user.upsert({
    where: { email: 'cashier@vertexpos.local' },
    update: {
      emailVerifiedAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
      forcePasswordReset: false
    },
    create: {
      email: 'cashier@vertexpos.local',
      name: 'Main Cashier',
      passwordHash,
      emailVerifiedAt: new Date()
    }
  });

  const existing = await prisma.shop.findFirst({ where: { ownerId: owner.id } });
  if (existing) {
    console.log('Seed already exists.');
    return;
  }

  const shop = await prisma.shop.create({
    data: {
      name: 'ProBuild Hardware Supply',
      legalBusinessName: 'ProBuild Hardware Supply Inc.',
      slug: 'probuild-hardware-main',
      posType: ShopType.HARDWARE,
      phone: '09171234567',
      email: 'main@probuild.local',
      address: 'Quezon City, Metro Manila',
      ownerId: owner.id
    }
  });

  await prisma.shopSetting.create({
    data: {
      shopId: shop.id,
      currencyCode: 'PHP',
      timezone: 'Asia/Manila',
      taxMode: 'EXCLUSIVE',
      currencySymbol: '₱',
      taxRate: 12,
      defaultPaymentMethods: ['Cash', 'Card', 'E-Wallet'],
      receiptHeader: 'ProBuild Hardware Supply',
      receiptFooter: 'Thank you for choosing ProBuild. Build right, build with us.',
      receiptWidth: '80mm',
      printerName: 'Front Counter Thermal Printer',
      printerConnection: 'USB',
      barcodeScannerNotes: 'Scan the product barcode or SKU and press Enter at checkout.',
      lowStockThreshold: 10,
      openingFloatRequired: true,
      openingFloatAmount: 500,
      batchTrackingEnabled: false,
      expiryTrackingEnabled: false,
      fefoEnabled: false,
      expiryAlertDays: 30,
      salePrefix: 'SAL',
      receiptPrefix: 'RCP',
      purchasePrefix: 'PO',
      loyaltyEnabled: false
    }
  });

  await prisma.inventoryReason.createMany({
    data: INVENTORY_REASON_PRESETS.map((reason) => ({
      shopId: shop.id,
      code: reason.code,
      label: reason.label,
      isActive: true
    }))
  });

  await prisma.unitOfMeasure.createMany({
    data: DEFAULT_UNITS_OF_MEASURE.map((unit) => ({
      shopId: shop.id,
      code: unit.code,
      name: unit.name,
      isBase: unit.isBase,
      isActive: true
    }))
  });

  const units = await prisma.unitOfMeasure.findMany({
    where: { shopId: shop.id }
  });
  const pieceUnit = units.find((unit) => unit.code === 'PIECE')!;
  const boxUnit = units.find((unit) => unit.code === 'BOX')!;
  const cartonUnit = units.find((unit) => unit.code === 'CARTON')!;
  const packUnit = units.find((unit) => unit.code === 'PACK')!;
  const rollUnit = units.find((unit) => unit.code === 'ROLL')!;
  const kilogramUnit = units.find((unit) => unit.code === 'KILOGRAM')!;
  const gramUnit = units.find((unit) => unit.code === 'GRAM')!;
  const meterUnit = units.find((unit) => unit.code === 'METER')!;
  const millimeterUnit = units.find((unit) => unit.code === 'MILLIMETER')!;

  for (const [userId, role] of [
    [owner.id, ShopRole.ADMIN],
    [manager.id, ShopRole.MANAGER],
    [cashier.id, ShopRole.CASHIER]
  ] as const) {
    await prisma.userShop.create({
      data: {
        userId,
        shopId: shop.id,
        role,
        isActive: true,
        assignedAt: new Date()
      }
    });

    await prisma.user.update({
      where: { id: userId },
      data: { defaultShopId: shop.id }
    });
  }

  const branchShop = await prisma.shop.create({
    data: {
      name: 'ProBuild Hardware - South Branch',
      legalBusinessName: 'ProBuild Hardware Supply Inc.',
      slug: 'probuild-hardware-south',
      posType: ShopType.HARDWARE,
      phone: '09171234568',
      email: 'south@probuild.local',
      address: 'Las Piñas City, Metro Manila',
      ownerId: owner.id
    }
  });

  await prisma.shopSetting.create({
    data: {
      shopId: branchShop.id,
      currencyCode: 'PHP',
      currencySymbol: '₱',
      timezone: 'Asia/Manila',
      taxMode: 'EXCLUSIVE',
      taxRate: 12,
      defaultPaymentMethods: ['Cash', 'Card'],
      receiptHeader: 'ProBuild Hardware - South Branch',
      receiptFooter: 'Thank you for choosing ProBuild. Build right, build with us.',
      receiptWidth: '80mm',
      printerName: 'South Branch Counter Printer',
      printerConnection: 'NETWORK',
      barcodeScannerNotes: 'Use the wireless scanner cradle at the front counter.',
      lowStockThreshold: 8,
      openingFloatRequired: true,
      openingFloatAmount: 300,
      batchTrackingEnabled: false,
      expiryTrackingEnabled: false,
      fefoEnabled: false,
      expiryAlertDays: 30,
      salePrefix: 'SAL',
      receiptPrefix: 'RCP',
      purchasePrefix: 'PO',
      loyaltyEnabled: false
    }
  });

  await prisma.inventoryReason.createMany({
    data: INVENTORY_REASON_PRESETS.map((reason) => ({
      shopId: branchShop.id,
      code: reason.code,
      label: reason.label,
      isActive: true
    }))
  });

  await prisma.unitOfMeasure.createMany({
    data: DEFAULT_UNITS_OF_MEASURE.map((unit) => ({
      shopId: branchShop.id,
      code: unit.code,
      name: unit.name,
      isBase: unit.isBase,
      isActive: true
    }))
  });

  for (const [userId, role] of [
    [owner.id, ShopRole.ADMIN],
    [manager.id, ShopRole.MANAGER]
  ] as const) {
    await prisma.userShop.create({
      data: {
        userId,
        shopId: branchShop.id,
        role,
        isActive: true,
        assignedAt: new Date()
      }
    });
  }

  // --- Categories ---
  const powerTools = await prisma.category.create({
    data: { shopId: shop.id, name: 'Power Tools', slug: 'power-tools' }
  });
  const handTools = await prisma.category.create({
    data: { shopId: shop.id, name: 'Hand Tools', slug: 'hand-tools' }
  });
  const plumbing = await prisma.category.create({
    data: { shopId: shop.id, name: 'Plumbing Supplies', slug: 'plumbing-supplies' }
  });
  const electrical = await prisma.category.create({
    data: { shopId: shop.id, name: 'Electrical & Wiring', slug: 'electrical-wiring' }
  });
  const fasteners = await prisma.category.create({
    data: { shopId: shop.id, name: 'Fasteners & Fixings', slug: 'fasteners-fixings' }
  });
  const paint = await prisma.category.create({
    data: { shopId: shop.id, name: 'Paint & Coatings', slug: 'paint-coatings' }
  });
  const buildingMaterials = await prisma.category.create({
    data: { shopId: shop.id, name: 'Building Materials', slug: 'building-materials' }
  });
  const safety = await prisma.category.create({
    data: { shopId: shop.id, name: 'Safety Equipment', slug: 'safety-equipment' }
  });

  // --- Suppliers ---
  const toolsSupplier = await prisma.supplier.create({
    data: {
      shopId: shop.id,
      name: 'National Hardware Supply Corp.',
      contactName: 'Ramon Castillo',
      email: 'ramon@nathardware.local',
      phone: '09170000001',
      address: 'Valenzuela City, Metro Manila',
      notes: 'Power tools, hand tools, fasteners, safety equipment'
    }
  });

  const materialsSupplier = await prisma.supplier.create({
    data: {
      shopId: shop.id,
      name: 'Buildrite Materials Inc.',
      contactName: 'Grace Tan',
      email: 'grace@buildrite.local',
      phone: '09170000002',
      address: 'Caloocan City, Metro Manila',
      notes: 'Cement, pipes, paint, electrical materials'
    }
  });

  // --- Customers ---
  const contractorCustomer = await prisma.customer.create({
    data: {
      shopId: shop.id,
      type: CustomerType.INDIVIDUAL,
      firstName: 'Roberto',
      lastName: 'Dela Cruz',
      phone: '09181230001',
      email: 'roberto.delacruz@demo.local',
      address: 'Mandaluyong City',
      notes: 'Licensed contractor. Regular buyer of structural materials and power tools.'
    }
  });

  const businessCustomer = await prisma.customer.create({
    data: {
      shopId: shop.id,
      type: CustomerType.BUSINESS,
      businessName: 'Sandeep Construction Co.',
      contactPerson: 'Sandeep Singh',
      taxId: 'TIN-7712-5533',
      phone: '09181230002',
      email: 'purchasing@sandeepcon.local',
      address: 'Makati City',
      notes: 'Approved for customer credit. Bulk buyer of cement, rebar, and plumbing supplies.'
    }
  });

  await prisma.customer.create({
    data: {
      shopId: shop.id,
      type: CustomerType.INDIVIDUAL,
      firstName: 'Maria',
      lastName: 'Santos',
      phone: '09181230003',
      notes: 'Walk-in retail customer.',
      isActive: false
    }
  });

  // --- Products ---
  // Wire nails use GRAM as base (price per gram, sold by KILOGRAM)
  // Electrical wire uses MILLIMETER as base (price per mm, sold by METER/ROLL)
  // All others use PIECE
  const productData = [
    // Power Tools
    { categoryId: powerTools.id, baseUnitId: pieceUnit.id, sku: 'PTL-001', barcode: '480200100001', name: 'Rotary Drill 13mm', description: 'Variable-speed rotary drill, 13mm keyless chuck', cost: 1800, price: 2800, stockQty: 15, reorderPoint: 5 },
    { categoryId: powerTools.id, baseUnitId: pieceUnit.id, sku: 'PTL-002', barcode: '480200100002', name: 'Angle Grinder 4"', description: '4-inch angle grinder 850W', cost: 950, price: 1650, stockQty: 12, reorderPoint: 5 },
    { categoryId: powerTools.id, baseUnitId: pieceUnit.id, sku: 'PTL-003', barcode: '480200100003', name: 'Orbital Sander', description: 'Random orbital sander 150mm pad', cost: 780, price: 1200, stockQty: 8, reorderPoint: 3 },
    { categoryId: powerTools.id, baseUnitId: pieceUnit.id, sku: 'PTL-004', barcode: '480200100004', name: 'Jigsaw 500W', description: 'Variable-speed jigsaw, 500W motor', cost: 1200, price: 1950, stockQty: 6, reorderPoint: 3 },

    // Hand Tools
    { categoryId: handTools.id, baseUnitId: pieceUnit.id, sku: 'HTL-001', barcode: '480200100005', name: 'Claw Hammer 16oz', description: 'Fiberglass handle claw hammer', cost: 185, price: 320, stockQty: 30, reorderPoint: 10 },
    { categoryId: handTools.id, baseUnitId: pieceUnit.id, sku: 'HTL-002', barcode: '480200100006', name: 'Adjustable Wrench 12"', description: 'Chrome-plated adjustable wrench 12 inch', cost: 150, price: 280, stockQty: 25, reorderPoint: 10 },
    { categoryId: handTools.id, baseUnitId: pieceUnit.id, sku: 'HTL-003', barcode: '480200100007', name: 'Screwdriver Set 6pc', description: 'Magnetic tip screwdriver set, flat & Phillips', cost: 280, price: 450, stockQty: 20, reorderPoint: 8 },
    { categoryId: handTools.id, baseUnitId: pieceUnit.id, sku: 'HTL-004', barcode: '480200100008', name: 'Steel Tape Measure 5m', description: 'Locking steel tape measure 5m/16ft', cost: 95, price: 175, stockQty: 40, reorderPoint: 12 },

    // Plumbing
    { categoryId: plumbing.id, baseUnitId: pieceUnit.id, sku: 'PLM-001', barcode: '480200100009', name: 'PVC Pipe 1/2" x 3m', description: 'PVC pressure pipe, 1/2 inch diameter, 3 meter length', cost: 48, price: 85, stockQty: 120, reorderPoint: 30 },
    { categoryId: plumbing.id, baseUnitId: pieceUnit.id, sku: 'PLM-002', barcode: '480200100010', name: 'Ball Valve 1/2" Brass', description: 'Full-bore brass ball valve, 1/2 inch BSP', cost: 85, price: 145, stockQty: 50, reorderPoint: 15 },
    { categoryId: plumbing.id, baseUnitId: pieceUnit.id, sku: 'PLM-003', barcode: '480200100011', name: 'Teflon Tape 12m', description: 'PTFE thread seal tape 12 meter roll', cost: 12, price: 25, stockQty: 100, reorderPoint: 30 },
    { categoryId: plumbing.id, baseUnitId: pieceUnit.id, sku: 'PLM-004', barcode: '480200100012', name: 'PVC Elbow 1/2" 90°', description: 'PVC pressure elbow 90 degree, 1/2 inch', cost: 8, price: 18, stockQty: 200, reorderPoint: 50 },

    // Electrical
    { categoryId: electrical.id, baseUnitId: millimeterUnit.id, sku: 'ELC-001', barcode: '480200100013', name: 'Electrical Wire 2.0mm THHN', description: 'THHN solid copper wire 2.0mm, sold per meter (base: mm)', cost: 0.014, price: 0.018, stockQty: 300000, reorderPoint: 50000 },
    { categoryId: electrical.id, baseUnitId: pieceUnit.id, sku: 'ELC-002', barcode: '480200100014', name: 'Junction Box 4x4"', description: 'Metal junction box 4x4 inch with knockouts', cost: 22, price: 45, stockQty: 80, reorderPoint: 25 },
    { categoryId: electrical.id, baseUnitId: pieceUnit.id, sku: 'ELC-003', barcode: '480200100015', name: 'Circuit Breaker 20A', description: '20-ampere molded case circuit breaker', cost: 240, price: 380, stockQty: 20, reorderPoint: 8 },

    // Fasteners
    { categoryId: fasteners.id, baseUnitId: gramUnit.id, sku: 'FST-001', barcode: '480200100016', name: 'Common Wire Nails 2"', description: 'Bright steel common nails 2 inch, sold per kg (base: gram)', cost: 0.045, price: 0.065, stockQty: 50000, reorderPoint: 5000 },
    { categoryId: fasteners.id, baseUnitId: pieceUnit.id, sku: 'FST-002', barcode: '480200100017', name: 'Concrete Screw Bolt M8x80', description: 'Hex head concrete screw anchor M8x80mm', cost: 6, price: 12, stockQty: 500, reorderPoint: 100 },
    { categoryId: fasteners.id, baseUnitId: pieceUnit.id, sku: 'FST-003', barcode: '480200100018', name: 'Epoxy Anchor 380ml', description: 'Epoxy resin anchor injectable 380ml cartridge', cost: 320, price: 480, stockQty: 25, reorderPoint: 8 },

    // Paint
    { categoryId: paint.id, baseUnitId: pieceUnit.id, sku: 'PNT-001', barcode: '480200100019', name: 'Flat Latex Paint White 4L', description: 'Premium flat latex paint, white, 4 liter pail', cost: 420, price: 680, stockQty: 36, reorderPoint: 12 },
    { categoryId: paint.id, baseUnitId: pieceUnit.id, sku: 'PNT-002', barcode: '480200100020', name: 'Epoxy Floor Paint Gray 4L', description: 'Two-part epoxy floor coating, gray, 4 liter kit', cost: 680, price: 1050, stockQty: 18, reorderPoint: 6 },
    { categoryId: paint.id, baseUnitId: pieceUnit.id, sku: 'PNT-003', barcode: '480200100021', name: 'Paint Roller Set 9"', description: 'Paint roller frame + 2 sleeves + tray, 9 inch', cost: 115, price: 185, stockQty: 30, reorderPoint: 10 },

    // Building Materials
    { categoryId: buildingMaterials.id, baseUnitId: pieceUnit.id, sku: 'BLD-001', barcode: '480200100022', name: 'Portland Cement 40kg', description: 'Ordinary Portland cement Type I, 40 kg bag', cost: 180, price: 290, stockQty: 80, reorderPoint: 20 },
    { categoryId: buildingMaterials.id, baseUnitId: pieceUnit.id, sku: 'BLD-002', barcode: '480200100023', name: 'Red Fired Brick', description: 'Standard red fired clay brick, per piece', cost: 7, price: 12, stockQty: 2000, reorderPoint: 300 },
    { categoryId: buildingMaterials.id, baseUnitId: pieceUnit.id, sku: 'BLD-003', barcode: '480200100024', name: 'Steel Rebar 10mm x 6m', description: 'Deformed steel rebar 10mm diameter, 6 meter length', cost: 185, price: 290, stockQty: 60, reorderPoint: 15 },

    // Safety
    { categoryId: safety.id, baseUnitId: pieceUnit.id, sku: 'SFT-001', barcode: '480200100025', name: 'Safety Helmet', description: 'Type II hard hat, ABS, adjustable ratchet suspension', cost: 120, price: 220, stockQty: 35, reorderPoint: 10 },
    { categoryId: safety.id, baseUnitId: pieceUnit.id, sku: 'SFT-002', barcode: '480200100026', name: 'Safety Gloves (pair)', description: 'Cut-resistant work gloves, anti-slip grip', cost: 65, price: 120, stockQty: 50, reorderPoint: 15 },
    { categoryId: safety.id, baseUnitId: pieceUnit.id, sku: 'SFT-003', barcode: '480200100027', name: 'Dust Mask N95', description: 'N95 particulate respirator, 20-pack box', cost: 180, price: 280, stockQty: 25, reorderPoint: 8 }
  ];

  const products = [];
  for (const item of productData) {
    const product = await prisma.product.create({
      data: {
        shopId: shop.id,
        categoryId: item.categoryId,
        baseUnitOfMeasureId: item.baseUnitId,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        description: item.description,
        cost: item.cost,
        price: item.price,
        stockQty: item.stockQty,
        reorderPoint: item.reorderPoint
      }
    });
    products.push(product);
  }

  // --- Product images ---
  await prisma.productImage.createMany({
    data: [
      { productId: products[0].id, imageUrl: createSeedImageDataUrl('Drill', '#b45309'), altText: 'Rotary Drill', sortOrder: 0 },
      { productId: products[4].id, imageUrl: createSeedImageDataUrl('Hammer', '#78350f'), altText: 'Claw Hammer', sortOrder: 0 },
      { productId: products[8].id, imageUrl: createSeedImageDataUrl('PVC Pipe', '#0369a1'), altText: 'PVC Pipe', sortOrder: 0 },
      { productId: products[18].id, imageUrl: createSeedImageDataUrl('Paint', '#4d7c0f'), altText: 'Latex Paint', sortOrder: 0 },
      { productId: products[21].id, imageUrl: createSeedImageDataUrl('Cement', '#57534e'), altText: 'Portland Cement', sortOrder: 0 },
      { productId: products[24].id, imageUrl: createSeedImageDataUrl('Helmet', '#dc2626'), altText: 'Safety Helmet', sortOrder: 0 }
    ]
  });

  // --- UOM Conversions ---
  // Electrical wire: METER (1000mm), ROLL (50m = 50,000mm)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[12].id, unitOfMeasureId: meterUnit.id, ratioToBase: 1000 },
      { productId: products[12].id, unitOfMeasureId: rollUnit.id, ratioToBase: 50000 }
    ]
  });

  // Wire nails: KILOGRAM (1000g), BOX (25kg = 25,000g)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[15].id, unitOfMeasureId: kilogramUnit.id, ratioToBase: 1000 },
      { productId: products[15].id, unitOfMeasureId: boxUnit.id, ratioToBase: 25000 }
    ]
  });

  // Concrete screw: PACK (100pcs), BOX (500pcs)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[16].id, unitOfMeasureId: packUnit.id, ratioToBase: 100 },
      { productId: products[16].id, unitOfMeasureId: boxUnit.id, ratioToBase: 500 }
    ]
  });

  // Paint: CARTON (12 pails per carton)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[18].id, unitOfMeasureId: cartonUnit.id, ratioToBase: 12 },
      { productId: products[19].id, unitOfMeasureId: cartonUnit.id, ratioToBase: 12 }
    ]
  });

  // PVC pipe: PACK (10 pipes per pack)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[8].id, unitOfMeasureId: packUnit.id, ratioToBase: 10 }
    ]
  });

  // Teflon tape: BOX (24 rolls per box)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[10].id, unitOfMeasureId: boxUnit.id, ratioToBase: 24 }
    ]
  });

  // Cement: PACK treated as pallet (40 bags per pallet)
  await prisma.productUomConversion.createMany({
    data: [
      { productId: products[21].id, unitOfMeasureId: packUnit.id, ratioToBase: 40 }
    ]
  });

  // --- Price history ---
  await prisma.productPriceHistory.createMany({
    data: [
      {
        productId: products[21].id,
        previousPrice: 265,
        newPrice: 290,
        effectiveDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14),
        changedByUserId: manager.id,
        note: 'Supplier price increase on cement. Adjusted retail.'
      }
    ]
  });

  // --- Opening stock movements ---
  for (const product of products) {
    if (Number(product.stockQty) > 0) {
      await prisma.inventoryMovement.create({
        data: {
          shopId: shop.id,
          productId: product.id,
          type: 'OPENING_STOCK',
          qtyChange: product.stockQty,
          userId: owner.id,
          notes: 'Seed opening stock'
        }
      });
    }
  }

  // --- Branch setup ---
  const branchPieceUnit = await prisma.unitOfMeasure.findFirstOrThrow({
    where: { shopId: branchShop.id, code: 'PIECE' }
  });

  const branchPlumbing = await prisma.category.create({
    data: { shopId: branchShop.id, name: 'Plumbing Supplies', slug: 'plumbing-supplies' }
  });
  const branchPaint = await prisma.category.create({
    data: { shopId: branchShop.id, name: 'Paint & Coatings', slug: 'paint-coatings' }
  });

  const branchCement = await prisma.product.create({
    data: {
      shopId: branchShop.id,
      categoryId: branchPlumbing.id,
      baseUnitOfMeasureId: branchPieceUnit.id,
      sku: 'BLD-001',
      barcode: '480200100022',
      name: 'Portland Cement 40kg',
      description: 'Ordinary Portland cement Type I, 40 kg bag',
      cost: 180,
      price: 290,
      stockQty: 30,
      reorderPoint: 10
    }
  });

  const branchPaint4L = await prisma.product.create({
    data: {
      shopId: branchShop.id,
      categoryId: branchPaint.id,
      baseUnitOfMeasureId: branchPieceUnit.id,
      sku: 'PNT-001',
      barcode: '480200100019',
      name: 'Flat Latex Paint White 4L',
      description: 'Premium flat latex paint, white, 4 liter pail',
      cost: 420,
      price: 680,
      stockQty: 12,
      reorderPoint: 6
    }
  });

  for (const branchProduct of [branchCement, branchPaint4L]) {
    await prisma.inventoryMovement.create({
      data: {
        shopId: branchShop.id,
        productId: branchProduct.id,
        type: 'OPENING_STOCK',
        qtyChange: branchProduct.stockQty,
        userId: owner.id,
        notes: 'Seed opening stock for branch'
      }
    });
  }

  // --- Purchase Order ---
  const purchase = await prisma.purchaseOrder.create({
    data: {
      shopId: shop.id,
      supplierId: materialsSupplier.id,
      purchaseNumber: 'PO-20260601-0001',
      status: PurchaseStatus.FULLY_RECEIVED,
      totalAmount: 40160,
      receivedAt: new Date(),
      notes: 'Initial stock replenishment — cement, paint, PVC pipe',
      items: {
        create: [
          {
            productId: products[8].id,
            unitOfMeasureId: packUnit.id,
            unitCode: packUnit.code,
            unitName: packUnit.name,
            productName: products[8].name,
            qty: 10,
            ratioToBase: 10,
            receivedBaseQty: 100,
            unitCost: 480,
            lineTotal: 4800
          },
          {
            productId: products[18].id,
            unitOfMeasureId: cartonUnit.id,
            unitCode: cartonUnit.code,
            unitName: cartonUnit.name,
            productName: products[18].name,
            qty: 3,
            ratioToBase: 12,
            receivedBaseQty: 36,
            unitCost: 5040,
            lineTotal: 15120
          },
          {
            productId: products[21].id,
            unitOfMeasureId: packUnit.id,
            unitCode: packUnit.code,
            unitName: packUnit.name,
            productName: products[21].name,
            qty: 2,
            ratioToBase: 40,
            receivedBaseQty: 80,
            unitCost: 7200,
            lineTotal: 14400
          },
          {
            productId: products[15].id,
            unitOfMeasureId: boxUnit.id,
            unitCode: boxUnit.code,
            unitName: boxUnit.name,
            productName: products[15].name,
            qty: 2,
            ratioToBase: 25000,
            receivedBaseQty: 50000,
            unitCost: 1125,
            lineTotal: 2250
          }
        ]
      },
      supplierInvoice: {
        create: {
          shopId: shop.id,
          supplierId: materialsSupplier.id,
          invoiceNumber: 'BRI-INV-0601',
          invoiceDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5),
          dueDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 25),
          totalAmount: 40160,
          paymentStatus: PayableStatus.PARTIALLY_PAID,
          notes: 'Seeded supplier invoice for opening replenishment'
        }
      }
    },
    include: {
      items: true,
      supplierInvoice: true
    }
  });

  await prisma.purchaseReceipt.create({
    data: {
      shopId: shop.id,
      purchaseId: purchase.id,
      receivedByUserId: manager.id,
      receivedAt: purchase.receivedAt ?? new Date(),
      notes: 'Full delivery received at main branch',
      items: {
        create: purchase.items.map((item) => ({
          purchaseItemId: item.id,
          productId: item.productId,
          qtyReceived: item.qty
        }))
      }
    }
  });

  for (const [index, qty, costPerBase] of [
    [8, 100, 48],    // PVC Pipe
    [18, 36, 420],   // Latex Paint
    [21, 80, 180],   // Cement
    [15, 50000, 0.045] // Wire Nails (grams)
  ] as const) {
    await prisma.product.update({
      where: { id: products[index].id },
      data: { stockQty: { increment: qty }, cost: costPerBase }
    });

    await prisma.inventoryMovement.create({
      data: {
        shopId: shop.id,
        productId: products[index].id,
        type: 'PURCHASE_RECEIVED',
        qtyChange: qty,
        referenceId: purchase.id,
        userId: manager.id,
        notes: 'Seed purchase receipt'
      }
    });
  }

  await prisma.supplierPayment.create({
    data: {
      shopId: shop.id,
      supplierInvoiceId: purchase.supplierInvoice!.id,
      method: 'Bank Transfer',
      amount: 20000,
      referenceNumber: 'BT-OPEN-20000',
      paidAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
      createdByUserId: manager.id
    }
  });

  await prisma.accountsPayableEntry.create({
    data: {
      shopId: shop.id,
      supplierId: materialsSupplier.id,
      supplierInvoiceId: purchase.supplierInvoice!.id,
      amountDue: 40160,
      amountPaid: 20000,
      balance: 20160,
      status: PayableStatus.PARTIALLY_PAID,
      dueDate: purchase.supplierInvoice!.dueDate
    }
  });

  // --- Supplier return: damaged drill units ---
  const supplierReturn = await prisma.supplierReturn.create({
    data: {
      shopId: shop.id,
      supplierId: toolsSupplier.id,
      createdByUserId: manager.id,
      approvedByUserId: manager.id,
      status: SupplierReturnStatus.POSTED,
      returnNumber: 'RTS-20260605-0001',
      reasonSummary: 'Two angle grinders received with cracked guards',
      notes: 'Units arrived with cracked safety guards. Returned for replacement.',
      creditMemoNumber: 'CM-0001',
      creditMemoDate: new Date(Date.now() - 1000 * 60 * 60 * 18),
      creditAmount: 1900,
      creditMemoStatus: SupplierCreditMemoStatus.ISSUED,
      postedAt: new Date(Date.now() - 1000 * 60 * 60 * 18),
      items: {
        create: [
          {
            productId: products[1].id,
            productNameSnapshot: products[1].name,
            qty: 2,
            unitCost: 950,
            lineTotal: 1900,
            reason: SupplierReturnReason.DAMAGED_FROM_SUPPLIER,
            disposition: SupplierReturnDisposition.DAMAGED
          }
        ]
      }
    }
  });

  await prisma.product.update({
    where: { id: products[1].id },
    data: { stockQty: { decrement: 2 } }
  });

  await prisma.inventoryMovement.create({
    data: {
      shopId: shop.id,
      productId: products[1].id,
      type: 'SUPPLIER_RETURN_POSTED',
      qtyChange: -2,
      referenceId: supplierReturn.id,
      userId: manager.id,
      notes: 'Seed supplier return — cracked safety guards'
    }
  });

  // --- Sales ---
  const contractorSale = await prisma.sale.create({
    data: {
      shopId: shop.id,
      cashierUserId: cashier.id,
      customerId: contractorCustomer.id,
      saleNumber: 'SAL-20260610-0001',
      receiptNumber: 'RCP-20260610-0001',
      customerName: 'Roberto Dela Cruz',
      customerPhone: contractorCustomer.phone,
      subtotal: 4710,
      taxAmount: 565.2,
      discountAmount: 0,
      totalAmount: 5275.2,
      changeDue: 0,
      paymentMethod: 'Cash',
      isCreditSale: false,
      loyaltyPointsEarned: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscountAmount: 0,
      notes: 'Seed contractor sale — power tools and safety equipment.',
      cashierName: cashier.name,
      items: {
        create: [
          { productId: products[0].id, productName: products[0].name, qty: 1, unitPrice: 2800, lineTotal: 2800 },
          { productId: products[4].id, productName: products[4].name, qty: 3, unitPrice: 320, lineTotal: 960 },
          { productId: products[24].id, productName: products[24].name, qty: 4, unitPrice: 220, lineTotal: 880 },
          { productId: products[25].id, productName: products[25].name, qty: 2, unitPrice: 35, lineTotal: 70 }
        ]
      },
      payments: {
        create: [{ method: 'Cash', amount: 5275.2 }]
      }
    }
  });

  for (const [index, qty] of [[0, 1], [4, 3], [24, 4], [25, 2]] as const) {
    await prisma.product.update({ where: { id: products[index].id }, data: { stockQty: { decrement: qty } } });
    await prisma.inventoryMovement.create({
      data: { shopId: shop.id, productId: products[index].id, type: 'SALE_COMPLETED', qtyChange: -qty, referenceId: contractorSale.id, userId: cashier.id, notes: 'Seed contractor sale' }
    });
  }

  const businessCreditSale = await prisma.sale.create({
    data: {
      shopId: shop.id,
      cashierUserId: manager.id,
      customerId: businessCustomer.id,
      saleNumber: 'SAL-20260612-0001',
      receiptNumber: 'RCP-20260612-0001',
      customerName: businessCustomer.businessName,
      customerPhone: businessCustomer.phone,
      subtotal: 35920,
      taxAmount: 4310.4,
      discountAmount: 0,
      totalAmount: 40230.4,
      changeDue: 0,
      paymentMethod: 'Customer Credit',
      isCreditSale: true,
      loyaltyPointsEarned: 0,
      loyaltyPointsRedeemed: 0,
      loyaltyDiscountAmount: 0,
      notes: 'Seed bulk credit sale — cement and rebar for construction project.',
      cashierName: manager.name,
      items: {
        create: [
          { productId: products[21].id, productName: products[21].name, qty: 40, unitPrice: 290, lineTotal: 11600 },
          { productId: products[23].id, productName: products[23].name, qty: 30, unitPrice: 290, lineTotal: 8700 },
          { productId: products[8].id, productName: products[8].name, qty: 60, unitPrice: 85, lineTotal: 5100 },
          { productId: products[18].id, productName: products[18].name, qty: 15, unitPrice: 680, lineTotal: 10200 }
        ]
      }
    }
  });

  const businessReceivable = await prisma.customerCreditLedger.create({
    data: {
      shopId: shop.id,
      customerId: businessCustomer.id,
      saleId: businessCreditSale.id,
      dueDate: new Date(Date.now() - 1000 * 60 * 60 * 24 * 8),
      originalAmount: 40230.4,
      balance: 40230.4,
      status: CustomerCreditStatus.OPEN
    }
  });

  await prisma.receivablePayment.create({
    data: {
      shopId: shop.id,
      customerCreditLedgerId: businessReceivable.id,
      amount: 20000,
      method: 'Bank Transfer',
      referenceNumber: 'AR-20260615-20000',
      paidAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 4),
      createdByUserId: manager.id
    }
  });

  await prisma.customerCreditLedger.update({
    where: { id: businessReceivable.id },
    data: { balance: 20230.4, status: CustomerCreditStatus.OVERDUE }
  });

  for (const [index, qty] of [[21, 40], [23, 30], [8, 60], [18, 15]] as const) {
    await prisma.product.update({ where: { id: products[index].id }, data: { stockQty: { decrement: qty } } });
    await prisma.inventoryMovement.create({
      data: { shopId: shop.id, productId: products[index].id, type: 'SALE_COMPLETED', qtyChange: -qty, referenceId: businessCreditSale.id, userId: manager.id, notes: 'Seed bulk credit sale' }
    });
  }

  // --- Branch transfer ---
  const stockTransfer = await prisma.stockTransfer.create({
    data: {
      fromShopId: shop.id,
      toShopId: branchShop.id,
      createdByUserId: manager.id,
      receivedByUserId: manager.id,
      transferNumber: 'TRF-20260615-0001',
      status: 'RECEIVED',
      notes: 'Rebalanced paint inventory to the south branch after weekend stock depletion.',
      sentAt: new Date(Date.now() - 1000 * 60 * 60 * 12),
      receivedAt: new Date(Date.now() - 1000 * 60 * 60 * 10),
      items: {
        create: [
          {
            fromProductId: products[18].id,
            toProductId: branchPaint4L.id,
            productNameSnapshot: products[18].name,
            destinationProductNameSnapshot: branchPaint4L.name,
            qty: 6
          }
        ]
      }
    }
  });

  await prisma.product.update({ where: { id: products[18].id }, data: { stockQty: { decrement: 6 } } });
  await prisma.inventoryMovement.create({
    data: { shopId: shop.id, productId: products[18].id, type: 'TRANSFER_OUT', qtyChange: -6, referenceId: stockTransfer.id, userId: manager.id, notes: 'Seed branch transfer out' }
  });

  await prisma.product.update({ where: { id: branchPaint4L.id }, data: { stockQty: { increment: 6 } } });
  await prisma.inventoryMovement.create({
    data: { shopId: branchShop.id, productId: branchPaint4L.id, type: 'TRANSFER_IN', qtyChange: 6, referenceId: stockTransfer.id, userId: manager.id, notes: 'Seed branch transfer in' }
  });

  // --- Closed cash session ---
  const seededCashSession = await prisma.cashSession.create({
    data: {
      shopId: shop.id,
      userId: cashier.id,
      openedAt: new Date(Date.now() - 1000 * 60 * 60 * 9),
      openingFloat: 500,
      closedAt: new Date(Date.now() - 1000 * 60 * 60 * 2),
      closingExpected: 5775.2,
      closingActual: 5770,
      variance: -5.2,
      notes: 'Seeded closeout — small short count after recount.',
      status: CashSessionStatus.CLOSED
    }
  });

  // --- Activity log ---
  await prisma.activityLog.createMany({
    data: [
      { shopId: shop.id, userId: owner.id, action: 'SHOP_ONBOARDED', entityType: 'Shop', entityId: shop.id, description: `Completed onboarding for ${shop.name}.` },
      { shopId: shop.id, userId: manager.id, action: 'PURCHASE_RECEIVED', entityType: 'PurchaseOrder', entityId: purchase.id, description: `Received purchase ${purchase.purchaseNumber}.` },
      { shopId: shop.id, userId: manager.id, action: 'SUPPLIER_RETURN_POSTED', entityType: 'SupplierReturn', entityId: supplierReturn.id, description: `Posted supplier return ${supplierReturn.returnNumber}.` },
      { shopId: shop.id, userId: manager.id, action: 'STOCK_TRANSFER_SENT', entityType: 'StockTransfer', entityId: stockTransfer.id, description: `Sent stock transfer ${stockTransfer.transferNumber}.` },
      { shopId: shop.id, userId: cashier.id, action: 'REGISTER_CLOSED', entityType: 'CashSession', entityId: seededCashSession.id, description: 'Closed register session after end-of-day count.' }
    ]
  });

  // --- Auth audit log ---
  await prisma.authAuditLog.createMany({
    data: [
      { userId: owner.id, shopId: shop.id, action: 'LOGIN_SUCCESS', email: owner.email, createdAt: new Date(Date.now() - 1000 * 60 * 20) },
      { userId: manager.id, shopId: shop.id, action: 'LOGIN_SUCCESS', email: manager.email, createdAt: new Date(Date.now() - 1000 * 60 * 70) },
      { userId: cashier.id, shopId: shop.id, action: 'LOGIN_SUCCESS', email: cashier.email, createdAt: new Date(Date.now() - 1000 * 60 * 140) }
    ]
  });

  // --- Document sequences ---
  await prisma.documentSequence.createMany({
    data: [
      { shopId: shop.id, type: DocumentSequenceType.SALE, dateKey: '20260610', value: 1 },
      { shopId: shop.id, type: DocumentSequenceType.RECEIPT, dateKey: '20260610', value: 1 },
      { shopId: shop.id, type: DocumentSequenceType.PURCHASE, dateKey: '20260601', value: 1 },
      { shopId: shop.id, type: DocumentSequenceType.TRANSFER, dateKey: '20260615', value: 1 },
      { shopId: branchShop.id, type: DocumentSequenceType.TRANSFER, dateKey: '20260615', value: 0 }
    ]
  });

  // --- Worker jobs ---
  await prisma.workerJob.createMany({
    data: [
      { shopId: shop.id, type: WorkerJobType.LOW_STOCK_SCAN },
      { shopId: shop.id, type: WorkerJobType.DAILY_SUMMARY }
    ]
  });

  console.log('Seeded successfully — ProBuild Hardware Supply');
  console.log('Owner:   owner@vertexpos.local / password123');
  console.log('Manager: manager@vertexpos.local / password123');
  console.log('Cashier: cashier@vertexpos.local / password123');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
