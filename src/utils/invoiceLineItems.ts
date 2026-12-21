export type InvoiceItem = {
  name: string;
  quantity: number;
  itemTotal?: number;
  price?: number;
  finalPrice?: number;
  unitPrice?: number;
  variantName?: string;
  addons?: Array<{ name: string; quantity?: number }>;
  isPromoStored?: boolean;
  pricing?: { finalPrice?: number; unitPrice?: number };
};

export type InvoiceLine = {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
  details: string[];
};

const itemUnitPrice = (item: InvoiceItem) =>
  Number(
    item.pricing?.finalPrice ??
      item.pricing?.unitPrice ??
      item.finalPrice ??
      item.unitPrice ??
      item.price ??
      0,
  );

const itemTotal = (item: InvoiceItem) =>
  Number(item.itemTotal ?? itemUnitPrice(item) * (item.quantity || 1));

export const buildInvoiceLineItems = (items: InvoiceItem[]): InvoiceLine[] => {
  const lines: InvoiceLine[] = [];

  for (const item of items || []) {
    const rawName = String(item.name || 'Item');
    const isComboChild = /^Combo Included:/i.test(rawName);
    const isFreebie = /^FREE:/i.test(rawName);
    const isPromo = Boolean(item.isPromoStored) || isFreebie || (isComboChild && itemTotal(item) === 0);
    const parent = lines[lines.length - 1];
    const detailName = rawName.replace(/^(Combo Included:|FREE:)\s*/i, '');
    const detail = [
      `${item.quantity || 1}× ${detailName}`,
      item.variantName ? `(${item.variantName})` : '',
      item.addons?.length ? `+ ${item.addons.map(addon => addon.name).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if ((isComboChild || isFreebie) && parent) {
      parent.details.push(`${isFreebie ? 'Free: ' : ''}${detail}`);
      if (!isPromo) parent.total += itemTotal(item);
      continue;
    }

    const quantity = item.quantity || 1;
    const total = itemTotal(item);
    lines.push({
      name: detailName,
      quantity,
      unitPrice: quantity ? total / quantity : total,
      total,
      details:
        item.variantName || item.addons?.length
          ? [
              [
                item.variantName ? `(${item.variantName})` : '',
                item.addons?.length ? `+ ${item.addons.map(addon => addon.name).join(', ')}` : '',
              ]
                .filter(Boolean)
                .join(' '),
            ]
          : [],
    });
  }

  return lines;
};
