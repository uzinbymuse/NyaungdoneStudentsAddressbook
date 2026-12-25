import { prisma } from "./prisma";
import { compareMyanmarNames, compareMyanmarText } from "./name-sort";

// Profiles eligible for the printed address book: VERIFIED and with
// BOOK_PUBLICATION consent granted (registration implies it, print is
// opt-out via admin). Sorted for the book (user decision 2026-12-25):
// domestic section first, then international; inside each section,
// Myanmar dictionary order by name (honorifics ignored for sorting),
// so a reader who knows only a name can find the entry like in a
// dictionary. Region/dormitory browsing lives in the back indexes.
// Shared by the B6 print page and the Word (.docx) download so both
// always carry exactly the same people in the same order. The admin
// can choose the order (2026-12-25): "name" = dictionary name order
// (default), "region" = grouped by region/country, name order inside,
// "region-letter" = same grouping plus letter subheadings inside.
export type PrintSort = "name" | "region" | "region-letter";

export async function loadPrintEligible(sort: PrintSort = "name") {
  const verified = await prisma.alumniProfile.findMany({
    where: { profileStatus: "VERIFIED" },
    include: { consents: true },
  });
  const eligible = verified.filter(
    (p) => p.consents.find((c) => c.consentType === "BOOK_PUBLICATION")?.granted === true
  );
  eligible.sort((a, b) => {
    if (a.isDomestic !== b.isDomestic) return a.isDomestic ? -1 : 1;
    if (sort === "region" || sort === "region-letter") {
      const placeA = a.isDomestic ? a.region || "အခြား" : a.countryName || "အခြား";
      const placeB = b.isDomestic ? b.region || "အခြား" : b.countryName || "အခြား";
      const byPlace = compareMyanmarText(placeA, placeB);
      if (byPlace !== 0) return byPlace;
    }
    return compareMyanmarNames(a.fullName, b.fullName);
  });
  return eligible;
}

export type PrintProfile = Awaited<ReturnType<typeof loadPrintEligible>>[number];
