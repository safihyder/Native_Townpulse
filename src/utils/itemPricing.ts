export interface ItemPrice {
  price?: number | null;
  displayPrice?: number | null;
  effectivePrice?: number | null;
  originalPrice?: number | null;
  isDefault?: boolean;
}

export interface PricedItem extends ItemPrice {
  hasVariants?: boolean;
  variants?: ItemPrice[] | null;
}

export interface ResolvedItemPricing {
  displayPrice: number;
  originalPrice: number | null;
}

function firstValidPrice(...prices: Array<number | null | undefined>): number | undefined {
  return prices.find(
    (price): price is number =>
      typeof price === 'number' && Number.isFinite(price) && price >= 0,
  );
}

export function resolveItemPricing(item: PricedItem): ResolvedItemPricing {
  const defaultVariant =
    item.hasVariants && item.variants?.length
      ? item.variants.find(variant => variant.isDefault) ?? item.variants[0]
      : undefined;

  const variantPrice = defaultVariant
    ? firstValidPrice(defaultVariant.displayPrice, defaultVariant.effectivePrice, defaultVariant.price)
    : undefined;
  const itemPrice = firstValidPrice(item.displayPrice, item.effectivePrice, item.price);
  const displayPrice = variantPrice ?? itemPrice ?? 0;
  const originalPrice = defaultVariant
    ? firstValidPrice(defaultVariant.originalPrice)
    : firstValidPrice(item.originalPrice);

  return {
    displayPrice,
    originalPrice: originalPrice != null && originalPrice > displayPrice ? originalPrice : null,
  };
}
