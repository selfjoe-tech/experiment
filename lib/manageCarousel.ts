/** Edits can only retain existing items, in a new order, never introduce media. */
export function selectExistingCarouselItems<T extends {src:string}>(current: readonly T[], order: unknown): T[] | null {
  if (!Array.isArray(order) || order.length < 2 || order.length > current.length ||
      order.some(src => typeof src !== "string") || new Set(order).size !== order.length) return null;
  const bySrc = new Map(current.map(item => [item.src, item]));
  const result: T[] = [];
  for (const src of order) {
    const item = bySrc.get(src);
    if (!item) return null;
    result.push(item);
  }
  return result;
}
export function moveCarouselItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 ||
      from >= next.length || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
