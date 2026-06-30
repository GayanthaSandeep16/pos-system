import { NextResponse } from 'next/server';
import { productUpdateSchema } from '@/lib/auth/validation';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { logActivity } from '@/lib/activity';
import { normalizeText } from '@/lib/inventory';
import { prisma } from '@/lib/prisma';
import { extractLocalProductUploadPaths, deleteLocalProductUploads } from '@/lib/product-images';

function serializeProduct(product: {
  cost: { toString(): string };
  price: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
  priceHistory: Array<{
    previousPrice: { toString(): string };
    newPrice: { toString(): string };
    effectiveDate: Date;
    createdAt: Date;
  }>;
  costHistory: Array<{
    previousCost: { toString(): string };
    newCost: { toString(): string };
    effectiveDate: Date;
    createdAt: Date;
  }>;
  images: Array<{ createdAt: Date }>;
}) {
  return {
    ...product,
    cost: product.cost.toString(),
    price: product.price.toString(),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    priceHistory: product.priceHistory.map((entry) => ({
      ...entry,
      previousPrice: entry.previousPrice.toString(),
      newPrice: entry.newPrice.toString(),
      effectiveDate: entry.effectiveDate.toISOString(),
      createdAt: entry.createdAt.toISOString()
    })),
    costHistory: product.costHistory.map((entry) => ({
      ...entry,
      previousCost: entry.previousCost.toString(),
      newCost: entry.newCost.toString(),
      effectiveDate: entry.effectiveDate.toISOString(),
      createdAt: entry.createdAt.toISOString()
    })),
    images: product.images.map((image) => ({
      ...image,
      createdAt: image.createdAt.toISOString()
    }))
  };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { shopId, userId } = await requirePermission('EDIT_PRODUCTS');
    const { id } = await params;
    const body = await request.json();
    const parsed = productUpdateSchema.safeParse({ ...body, id });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid update.' },
        { status: 400 }
      );
    }

    const existing = await prisma.product.findFirst({
      where: { id, shopId },
      include: {
        category: {
          select: {
            id: true,
            name: true
          }
        },
        images: {
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
        }
      }
    });

    if (!existing) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const nextName = parsed.data.name?.trim() ?? existing.name;
    const nextCategoryId =
      parsed.data.categoryId === undefined
        ? existing.categoryId
        : normalizeText(parsed.data.categoryId);
    const nextSku =
      parsed.data.sku === undefined ? existing.sku : normalizeText(parsed.data.sku);
    const nextBarcode =
      parsed.data.barcode === undefined ? existing.barcode : normalizeText(parsed.data.barcode);
    const nextChangeNote =
      parsed.data.changeNote === undefined ? null : normalizeText(parsed.data.changeNote);
    const nextImages =
      parsed.data.images === undefined
        ? existing.images.map((image) => ({
            imageUrl: image.imageUrl,
            altText: image.altText,
            sortOrder: image.sortOrder
          }))
        : parsed.data.images.map((image) => ({
            imageUrl: image.imageUrl.trim(),
            altText: normalizeText(image.altText),
            sortOrder: image.sortOrder
          }));

    if (parsed.data.stockQty !== undefined && parsed.data.stockQty !== Number(existing.stockQty)) {
      return NextResponse.json(
        { error: 'Change stock using inventory adjustments or purchases instead.' },
        { status: 400 }
      );
    }

    const [category, duplicateByName, duplicateBySku, duplicateByBarcode] = await Promise.all([
      nextCategoryId
        ? prisma.category.findFirst({
            where: { id: nextCategoryId, shopId, isActive: true },
            select: { id: true }
          })
        : Promise.resolve(null),
      prisma.product.findFirst({
        where: {
          shopId,
          id: { not: id },
          name: {
            equals: nextName,
            mode: 'insensitive'
          }
        },
        select: { id: true }
      }),
      nextSku
        ? prisma.product.findFirst({
            where: { shopId, id: { not: id }, sku: nextSku },
            select: { id: true }
          })
        : Promise.resolve(null),
      nextBarcode
        ? prisma.product.findFirst({
            where: { shopId, id: { not: id }, barcode: nextBarcode },
            select: { id: true }
          })
        : Promise.resolve(null)
    ]);

    if (nextCategoryId && !category) {
      return NextResponse.json({ error: 'Selected category was not found.' }, { status: 404 });
    }

    if (duplicateByName) {
      return NextResponse.json(
        { error: 'A product with this name already exists in this shop.' },
        { status: 409 }
      );
    }

    if (duplicateBySku) {
      return NextResponse.json({ error: 'A product with this SKU already exists.' }, { status: 409 });
    }

    if (duplicateByBarcode) {
      return NextResponse.json({ error: 'A product with this barcode already exists.' }, { status: 409 });
    }

    const priceChanged =
      parsed.data.price !== undefined && Number(existing.price) !== parsed.data.price;
    const costChanged =
      parsed.data.cost !== undefined && Number(existing.cost) !== parsed.data.cost;

    const previousLocalImagePaths = extractLocalProductUploadPaths(existing.images.map((image) => image.imageUrl));
    const nextLocalImagePaths = extractLocalProductUploadPaths(nextImages.map((image) => image.imageUrl));
    const localImagePathsToDelete = previousLocalImagePaths.filter((imagePath) => !nextLocalImagePaths.includes(imagePath));

    const updatedProduct = await prisma.$transaction(async (tx) => {
      if (priceChanged) {
        await tx.productPriceHistory.create({
          data: {
            productId: existing.id,
            previousPrice: existing.price,
            newPrice: parsed.data.price!,
            effectiveDate: new Date(),
            changedByUserId: userId,
            note: nextChangeNote
          }
        });

        await logActivity({
          tx,
          shopId,
          userId,
          action: 'PRODUCT_PRICE_CHANGED',
          entityType: 'Product',
          entityId: existing.id,
          description: `Changed selling price for ${existing.name}.`,
          metadata: {
            previousPrice: Number(existing.price),
            nextPrice: parsed.data.price!,
            note: nextChangeNote
          }
        });
      }

      if (costChanged) {
        await tx.productCostHistory.create({
          data: {
            productId: existing.id,
            previousCost: existing.cost,
            newCost: parsed.data.cost!,
            effectiveDate: new Date(),
            changedByUserId: userId,
            note: nextChangeNote
          }
        });

        await logActivity({
          tx,
          shopId,
          userId,
          action: 'PRODUCT_COST_CHANGED',
          entityType: 'Product',
          entityId: existing.id,
          description: `Changed cost basis for ${existing.name}.`,
          metadata: {
            previousCost: Number(existing.cost),
            nextCost: parsed.data.cost!,
            note: nextChangeNote
          }
        });
      }

      const product = await tx.product.update({
        where: { id },
        data: {
          categoryId: nextCategoryId,
          sku: nextSku,
          barcode: nextBarcode,
          name: nextName,
          description:
            parsed.data.description === undefined
              ? existing.description
              : normalizeText(parsed.data.description),
          cost: parsed.data.cost ?? existing.cost,
          price: parsed.data.price ?? existing.price,
          reorderPoint: parsed.data.reorderPoint ?? existing.reorderPoint,
          location: parsed.data.location === undefined ? existing.location : normalizeText(parsed.data.location),
          rackNumber: parsed.data.rackNumber === undefined ? existing.rackNumber : normalizeText(parsed.data.rackNumber),
          images: {
            deleteMany: {},
            create: nextImages.map((image) => ({
              imageUrl: image.imageUrl,
              altText: image.altText,
              sortOrder: image.sortOrder
            }))
          },
          isActive: parsed.data.isActive ?? existing.isActive
        },
        include: {
          category: {
            select: {
              id: true,
              name: true
            }
          },
          images: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
          },
          priceHistory: {
            include: {
              changedByUser: {
                select: { id: true, name: true, email: true }
              }
            },
            orderBy: { effectiveDate: 'desc' },
            take: 5
          },
          costHistory: {
            include: {
              changedByUser: {
                select: { id: true, name: true, email: true }
              }
            },
            orderBy: { effectiveDate: 'desc' },
            take: 5
          }
        }
      });

      await logActivity({
        tx,
        shopId,
        userId,
        action:
          existing.isActive !== product.isActive
            ? product.isActive
              ? 'PRODUCT_UNARCHIVED'
              : 'PRODUCT_ARCHIVED'
            : 'PRODUCT_UPDATED',
        entityType: 'Product',
        entityId: product.id,
        description:
          existing.isActive !== product.isActive
            ? `${product.isActive ? 'Restored' : 'Archived'} product ${product.name}.`
            : `Updated product ${product.name}.`,
        metadata: {
          previousName: existing.name,
          isActive: product.isActive,
          imageCount: product.images.length,
          priceChanged,
          costChanged
        }
      });

      return product;
    });

    if (localImagePathsToDelete.length) {
      try {
        await deleteLocalProductUploads(localImagePathsToDelete);
      } catch (cleanupError) {
        console.error('Failed to remove replaced product images:', cleanupError);
      }
    }

    return NextResponse.json({ product: serializeProduct(updatedProduct) });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to update product.');
  }
}
