import { dedupeAddressParts } from "./myanmar-utils";

// One print-book entry, exactly as it appears in the book. Shared by
// the admin print page, the Word download, and the member's own
// Print Proof preview on the Profile page, so what a member sees in
// the preview is character-for-character what gets printed.
// Format settled with the admin 2026-12-19 — exactly three lines;
// degree, batch year, role and ND-code left out, current monastery
// on its own line, address and phone sharing the third line:
//   - အမည် (မွေးဇာတိ) (ကျောင်းဆောင်)
//   လက်ရှိကျောင်းတိုက်
//   တိုင်း/ပြည်နယ်၊ မြို့နယ်၊ ရွာ/ရပ်ကွက်၊ ဖုန်း: 09...

export interface BookEntryLines {
  name: string;
  // "(birthplace) (dormitory)" — flows on the same line as the name
  // and wraps with the page width.
  detailLine: string;
  monasteryLine: string;
  addressLine: string;
  phone: string | null;
}

export interface BookProfileLike {
  fullName: string;
  birthplace: string;
  dormitory: string;
  currentMonastery?: string | null;
  region?: string | null;
  township?: string | null;
  city: string;
  countryName: string;
  wardOrVillage?: string | null;
  showWardPrint: boolean;
  isDomestic: boolean;
}

export function buildEntryLines(p: BookProfileLike, phone: string | null): BookEntryLines {
  const detailLine = [
    p.birthplace ? `(${p.birthplace})` : null,
    p.dormitory && p.dormitory !== "မသတ်မှတ်" ? `(${p.dormitory})` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const monasteryLine = p.currentMonastery?.trim() ?? "";
  const addressLine = dedupeAddressParts(
    p.isDomestic
      ? [p.region, p.township, p.city, p.showWardPrint ? p.wardOrVillage : null]
      : [p.countryName, p.region, p.city, p.showWardPrint ? p.wardOrVillage : null]
  ).join("၊ ");
  return { name: p.fullName, detailLine, monasteryLine, addressLine, phone };
}
