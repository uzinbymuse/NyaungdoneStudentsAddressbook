// Myanmar dictionary-order name sorting, shared by the web directory
// and the printed address book.
//
// Myanmar dictionary order is syllable-based (consonant, medial,
// final, vowel, tone) — plain codepoint sort does not match it.
// Intl.Collator("my") implements the CLDR Myanmar tailorings, which
// follow the Myanmar Language Commission spelling-book order.
//
// Honorific prefixes are stripped for sorting only (display keeps the
// full name): without this, nearly every monk clusters under အ
// (အရှင်) or ဘ (ဘဒ္ဒန္တ) and the book cannot be searched by name.

// "ဦ" alone is included because the honorific is sometimes written
// without the း (user example 2026-12-25: ဦပညာသေဋ္ဌ files under ပ).
const HONORIFIC_PREFIXES = ["ဆရာတော်", "အရှင်", "ဘဒ္ဒန္တ", "ဦး", "ဒေါ်", "ဦ"];

export function stripHonorific(name: string): string {
  const trimmed = name.trim();
  for (const prefix of HONORIFIC_PREFIXES) {
    if (trimmed.startsWith(prefix) && trimmed.length > prefix.length) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  return trimmed;
}

let collator: Intl.Collator | null = null;
function myCollator(): Intl.Collator {
  if (!collator) collator = new Intl.Collator("my");
  return collator;
}

// Compare two Myanmar strings in dictionary order.
export function compareMyanmarText(a: string, b: string): number {
  return myCollator().compare(a, b);
}

// Compare two person names in dictionary order, ignoring honorifics.
export function compareMyanmarNames(a: string, b: string): number {
  const byStripped = myCollator().compare(stripHonorific(a), stripHonorific(b));
  if (byStripped !== 0) return byStripped;
  return myCollator().compare(a, b);
}

// The dictionary letter a name files under (first letter of the
// honorific-stripped name), for letter headings in the print book.
export function nameLetterHeading(name: string): string {
  const stripped = stripHonorific(name);
  const first = stripped.charAt(0);
  const code = first.codePointAt(0) ?? 0;
  // Myanmar consonants and independent vowels: U+1000–U+102A.
  if (code >= 0x1000 && code <= 0x102a) return first;
  return "အခြား";
}
