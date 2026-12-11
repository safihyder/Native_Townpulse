import { resolveItemPricing } from '../src/utils/itemPricing';

test('prefers the backend display price and keeps a higher reference price', () => {
  expect(
    resolveItemPricing({
      price: 250,
      displayPrice: 275,
      effectivePrice: 260,
      originalPrice: 300,
    }),
  ).toEqual({ displayPrice: 275, originalPrice: 300 });
});

test('uses the default variant display and original prices', () => {
  expect(
    resolveItemPricing({
      hasVariants: true,
      price: 400,
      originalPrice: 500,
      variants: [
        { price: 100, originalPrice: 120 },
        { price: 200, displayPrice: 225, originalPrice: 250, isDefault: true },
      ],
    }),
  ).toEqual({ displayPrice: 225, originalPrice: 250 });
});

test('falls back to legacy item price when no resolved price is present', () => {
  expect(resolveItemPricing({ price: 180 })).toEqual({
    displayPrice: 180,
    originalPrice: null,
  });
});

test('suppresses an original price that is not higher than the display price', () => {
  expect(resolveItemPricing({ displayPrice: 220, originalPrice: 200 })).toEqual({
    displayPrice: 220,
    originalPrice: null,
  });
});
