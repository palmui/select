export function normalizeLocationSearch(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/−/g, '-').trim()
}

/** Locale-independent query matching with localized and English region names. */
export interface CountrySearchRecord {
  readonly code: string;
  readonly callingCode: string;
  readonly keywords: string;
}
let englishNames: Intl.DisplayNames | undefined;
export function countrySearchKeywords(name: string, code: string): string {
  englishNames ??= new Intl.DisplayNames('en', { type:'region' });
  let english: string | undefined;
  try { english = englishNames.of(code); } catch (error) { if (!(error instanceof RangeError)) throw error; }
  return normalizeLocationSearch(name + ' ' + (english ?? code));
}
export function searchCountryOptions<T>(query: string, items: readonly T[], record: (item:T) => CountrySearchRecord): T[] {
  const term = normalizeLocationSearch(query);
  if (/^\+?\d+$/.test(term)) {
    const prefix = term.startsWith('+') ? term : '+' + term;
    return items.filter(item => record(item).callingCode.startsWith(prefix));
  }
  const matches = items.filter(item => {
    const raw = record(item);
    return raw.keywords.includes(term) || raw.code.toLowerCase().startsWith(term);
  });
  const exact = matches.findIndex(item => record(item).code.toLowerCase() === term);
  if (exact > 0) matches.unshift(...matches.splice(exact, 1));
  return matches;
}
