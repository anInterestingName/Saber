export type DisplayValue = string | number;

export interface TranslationItem {
  value: string;
  label: string;
}

export type Translations = Record<string, { items: TranslationItem[] } | undefined>;
export type TranslationIndex = ReadonlyMap<string, string>;

export const indexTranslationItems = (items: readonly TranslationItem[]): TranslationIndex =>
  new Map(items.map(item => [item.value, item.label]));

export const resolveDisplayLabels = (
  value: DisplayValue | readonly DisplayValue[] | null | undefined,
  labels: TranslationIndex
) => {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter(item => item !== null && item !== undefined && item !== '')
    .map(item => ({ value: String(item), label: labels.get(String(item)) || undefined }));
};
