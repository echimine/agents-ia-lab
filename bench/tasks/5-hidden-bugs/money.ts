export function toCents(price: string): number {
  const cleaned = price.replace('€', '').replace(' ', '').replace(',', '.');
  return Math.floor(parseFloat(cleaned) * 100);
}
