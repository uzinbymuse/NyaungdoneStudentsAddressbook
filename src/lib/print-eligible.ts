import { prisma } from "./prisma";

// Profiles eligible for the printed address book: VERIFIED and with
// BOOK_PUBLICATION consent granted (registration implies it, print is
// opt-out via admin). Sorted for the book: domestic first by region,
// then international by country, seniority (batch year) then name
// inside each group. Shared by the B6 print page and the Word (.docx)
// download so both always carry exactly the same people.
export async function loadPrintEligible() {
  const verified = await prisma.alumniProfile.findMany({
    where: { profileStatus: "VERIFIED" },
    include: { consents: true },
    orderBy: [
      { isDomestic: "desc" },
      { region: "asc" },
      { countryName: "asc" },
      { batchYearMm: "asc" },
      { fullName: "asc" },
    ],
  });
  return verified.filter(
    (p) => p.consents.find((c) => c.consentType === "BOOK_PUBLICATION")?.granted === true
  );
}

export type PrintProfile = Awaited<ReturnType<typeof loadPrintEligible>>[number];
