const tiers = [
  { from: 5_000, rate: 0.05 },
  { from: 10_000, rate: 0.1 },
  { from: 50_000, rate: 0.15 },
];

export function discountFor(subtotal: number): number {
  const tier = tiers.find((t) => subtotal > t.from);
  return tier ? Math.round(subtotal * tier.rate) : 0;
}
