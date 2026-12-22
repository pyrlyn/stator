// @mode: ts
// @verdict: dynamic
// SUBSET.md: JSON.parse() crosses an unknown boundary before property access.

export function parse(s: string): number {
  const data: unknown = JSON.parse(s);
  return (data as { x: number }).x;
}
