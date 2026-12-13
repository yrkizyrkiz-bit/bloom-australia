/**
 * The current address with one query parameter set, or removed when the value
 * is null. Every other parameter is kept as it is.
 */
export function withQueryParam(
  pathname: string,
  search: string | null | undefined,
  param: string,
  value: string | null
): string {
  const params = new URLSearchParams((search ?? "").replace(/^\?/, ""));
  const clean = value?.trim();
  if (clean) {
    params.set(param, clean);
  } else {
    params.delete(param);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
