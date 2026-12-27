/** What stands in the address, behind ? or #: `?renderer=old#play=bots&arena=sands`. A name without a value is ''. */
export function address(): ReadonlyMap<string, string> {
  return new Map([...new URLSearchParams(location.search), ...new URLSearchParams(location.hash.slice(1))]);
}
