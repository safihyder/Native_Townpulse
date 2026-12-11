import { buildInvoiceLineItems } from '../src/utils/invoiceLineItems';

test('groups combo and freebie components under the ordered item', () => {
  const lines = buildInvoiceLineItems([
    { name: 'Family Combo', quantity: 1, itemTotal: 250 },
    {
      name: 'Combo Included: Drink',
      quantity: 2,
      itemTotal: 40,
      isPromoStored: false,
      pricing: { unitPrice: 20 },
    },
    { name: 'FREE: Dessert', quantity: 1, itemTotal: 0 },
  ]);

  expect(lines).toHaveLength(1);
  expect(lines[0].name).toBe('Family Combo');
  expect(lines[0].total).toBe(290);
  expect(lines[0].details).toEqual(['2× Drink', 'Free: 1× Dessert']);
});
