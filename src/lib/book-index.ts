import { compareMyanmarNames, compareMyanmarText } from "./name-sort";

// Back-of-book name indexes for the printed address book: names only,
// grouped by region/country and by dormitory, so the book can also be
// browsed by place or by dormitory even though the main entries are
// in dictionary name order. Pure module — shared by the print page
// and the Word (.docx) builder.

export interface NameIndexGroup {
  heading: string;
  names: string[];
}

export function buildNameIndex<T extends { fullName: string }>(
  items: T[],
  headingOf: (item: T) => string
): NameIndexGroup[] {
  const byHeading = new Map<string, string[]>();
  for (const item of items) {
    const heading = headingOf(item) || "အခြား";
    const list = byHeading.get(heading);
    if (list) list.push(item.fullName);
    else byHeading.set(heading, [item.fullName]);
  }
  return [...byHeading.entries()]
    .map(([heading, names]) => ({
      heading,
      names: names.sort(compareMyanmarNames),
    }))
    .sort((a, b) => compareMyanmarText(a.heading, b.heading));
}
