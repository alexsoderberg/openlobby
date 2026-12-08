const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  Object.getPrototypeOf(value) === Object.prototype;

const hasId = (value: unknown): value is { id: string } =>
  isPlainObject(value) && typeof value.id === "string";

/**
 * The previous item that `item` stands for: by `id` when every previous item has one (lobbies, so an insert or a
 * delete at the front does not shift the others), else by index.
 */
function previousItems(previous: unknown[]) {
  if (!previous.every(hasId))
    return (_item: unknown, index: number) => previous[index];
  const byId = new Map(previous.map((item) => [item.id, item]));
  return (item: unknown, index: number) =>
    hasId(item) ? byId.get(item.id) : previous[index];
}

/**
 * `next`, with every part that equals the same part of `previous` replaced by that previous part. Unchanged data
 * keeps its identity, so a reload with no change gives back `previous` itself and a changed lobby is the only new
 * object (REQ-0017: no re-render without a change, the Change marker on the changed lobby only). For JSON data.
 */
export function keepUnchanged<T>(previous: unknown, next: T): T {
  if (Object.is(previous, next)) return previous as T;
  if (Array.isArray(previous) && Array.isArray(next)) {
    const previousOf = previousItems(previous);
    const shared = next.map((item, index) =>
      keepUnchanged(previousOf(item, index), item),
    );
    const same =
      shared.length === previous.length &&
      shared.every((item, index) => item === previous[index]);
    return (same ? previous : shared) as T;
  }
  if (!isPlainObject(previous) || !isPlainObject(next)) return next;
  const keys = Object.keys(next);
  let same = keys.length === Object.keys(previous).length;
  const shared: Record<string, unknown> = {};
  for (const key of keys) {
    shared[key] = keepUnchanged(previous[key], next[key]);
    same &&= Object.hasOwn(previous, key) && shared[key] === previous[key];
  }
  return (same ? previous : shared) as T;
}
