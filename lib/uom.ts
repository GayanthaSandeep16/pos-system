import { prisma } from '@/lib/prisma';

export type UomDimensionType = 'COUNT' | 'WEIGHT' | 'VOLUME' | 'LENGTH' | 'AREA';

export type DefaultUom = {
  code: string;
  name: string;
  dimensionType: UomDimensionType;
  isBase: boolean;
  defaultRatioToBase?: number;
};

export const DEFAULT_UNITS_OF_MEASURE: DefaultUom[] = [
  // COUNT
  { code: 'PIECE', name: 'Piece', dimensionType: 'COUNT', isBase: true },
  { code: 'BOX', name: 'Box', dimensionType: 'COUNT', isBase: false },
  { code: 'PACK', name: 'Pack', dimensionType: 'COUNT', isBase: false },
  { code: 'CARTON', name: 'Carton', dimensionType: 'COUNT', isBase: false },
  { code: 'SET', name: 'Set', dimensionType: 'COUNT', isBase: false },
  { code: 'ROLL', name: 'Roll', dimensionType: 'COUNT', isBase: false },

  // WEIGHT (base: GRAM)
  { code: 'GRAM', name: 'Gram', dimensionType: 'WEIGHT', isBase: true },
  { code: 'KILOGRAM', name: 'Kilogram', dimensionType: 'WEIGHT', isBase: false, defaultRatioToBase: 1000 },
  { code: 'TON', name: 'Ton', dimensionType: 'WEIGHT', isBase: false, defaultRatioToBase: 1000000 },

  // VOLUME (base: MILLILITER)
  { code: 'MILLILITER', name: 'Milliliter', dimensionType: 'VOLUME', isBase: true },
  { code: 'LITER', name: 'Liter', dimensionType: 'VOLUME', isBase: false, defaultRatioToBase: 1000 },

  // LENGTH (base: MILLIMETER)
  { code: 'MILLIMETER', name: 'Millimeter', dimensionType: 'LENGTH', isBase: true },
  { code: 'CENTIMETER', name: 'Centimeter', dimensionType: 'LENGTH', isBase: false, defaultRatioToBase: 10 },
  { code: 'INCH', name: 'Inch', dimensionType: 'LENGTH', isBase: false, defaultRatioToBase: 25.4 },
  { code: 'FOOT', name: 'Foot', dimensionType: 'LENGTH', isBase: false, defaultRatioToBase: 304.8 },
  { code: 'METER', name: 'Meter', dimensionType: 'LENGTH', isBase: false, defaultRatioToBase: 1000 },

  // AREA (base: SQUARE_MM)
  { code: 'SQUARE_MM', name: 'Square MM', dimensionType: 'AREA', isBase: true },
  { code: 'SQUARE_FOOT', name: 'Square Foot', dimensionType: 'AREA', isBase: false, defaultRatioToBase: 92903 },
  { code: 'SQUARE_METER', name: 'Square Meter', dimensionType: 'AREA', isBase: false, defaultRatioToBase: 1000000 },
] as const;

export function normalizeUomCode(value: string) {
  return value.trim().toUpperCase();
}

export async function ensureUnitsOfMeasure(shopId: string) {
  await prisma.$transaction(
    DEFAULT_UNITS_OF_MEASURE.map((unit) =>
      prisma.unitOfMeasure.upsert({
        where: {
          shopId_code: {
            shopId,
            code: unit.code
          }
        },
        update: {
          name: unit.name,
          dimensionType: unit.dimensionType,
          isBase: unit.isBase,
          isActive: true
        },
        create: {
          shopId,
          code: unit.code,
          name: unit.name,
          dimensionType: unit.dimensionType,
          isBase: unit.isBase,
          isActive: true
        }
      })
    )
  );

  return prisma.unitOfMeasure.findMany({
    where: {
      shopId,
      isActive: true
    },
    orderBy: [{ dimensionType: 'asc' }, { isBase: 'desc' }, { name: 'asc' }]
  });
}

export function summarizeConversions(
  conversions: Array<{ unitName: string; ratioToBase: number }>,
  baseUnitName: string | null | undefined
) {
  if (!conversions.length || !baseUnitName) {
    return 'No pack conversions';
  }

  return conversions
    .map((conversion) => {
      const ratio = conversion.ratioToBase;
      const ratioDisplay = Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(4).replace(/\.?0+$/, '');
      return `1 ${conversion.unitName.toLowerCase()} = ${ratioDisplay} ${baseUnitName.toLowerCase()}`;
    })
    .join(' • ');
}

export function formatQty(value: number, unitName?: string | null) {
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/\.?0+$/, '');
  return unitName ? `${rounded} ${unitName}` : rounded;
}

export function dimensionTypeLabel(type: UomDimensionType) {
  switch (type) {
    case 'COUNT': return 'Count';
    case 'WEIGHT': return 'Weight';
    case 'VOLUME': return 'Volume';
    case 'LENGTH': return 'Length';
    case 'AREA': return 'Area';
  }
}
