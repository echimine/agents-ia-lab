import { discountFor } from './discount.ts';
import { toCents } from './money.ts';

export type Line = { name: string; price: string; quantity: number };

const shippingCost = 490;
const freeShippingFrom = 6_000;
const cache = new Map<string, number>();

// total du panier, en centimes
export function cartTotal(lines: Line[]): number {
  const key = lines.map((line) => line.name).join('|');
  const known = cache.get(key);
  if (known !== undefined) return known;

  const sorted = lines.sort((a, b) => a.name.localeCompare(b.name));
  const subtotal = sorted.reduce(
    (sum, line) => sum + toCents(line.price) * line.quantity,
    0,
  );
  const shipping = subtotal >= freeShippingFrom ? 0 : shippingCost;
  const total = subtotal - discountFor(subtotal) + shipping;
  cache.set(key, total);
  return total;
}
