const KNOWN_SUPPLIER_LABELS = new Map([
  ['sumistore', 'SumiStore'],
  ['canboso', 'CanBoSo'],
  ['vuavia', 'Vuavia'],
  ['nghienai', 'NghienAI'],
  ['lehai', 'LeHai Premium'],
]);

/**
 * Registry IDs are open ended. Unknown sources must remain identifiable in the
 * UI; silently calling one SumiStore hides which source needs attention.
 */
export function supplierDisplayName(supplierId: string | null | undefined): string {
  if (!supplierId) return 'Nguồn hàng';
  return KNOWN_SUPPLIER_LABELS.get(supplierId) ?? `Nguồn hàng (${supplierId})`;
}
