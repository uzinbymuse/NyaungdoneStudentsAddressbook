import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptField } from "@/lib/crypto";
import { dedupeAddressParts } from "@/lib/myanmar-utils";
import { PrintTriggerButton } from "@/components/PrintTriggerButton";

export const instant = false;

// Pocket print book — B6 trim (125 × 176 mm), chosen by the admin
// 2026-12-18 for easy carrying. The @page rules below make the
// browser's Save-as-PDF come out at exact B6 size with page numbers;
// the print shop prints from that PDF. Layout: cover page, section
// divider pages (ပြည်တွင်း / ပြည်ပ), entries grouped by region (or
// country abroad) so people are easy to find, one column, 11pt body
// for older readers. Per-section running headers are not possible in
// browser CSS print, so the region/country subheadings carry the
// navigation instead.
const PRINT_CSS = `
@page {
  size: 125mm 176mm;
  margin: 11mm 12mm 13mm 12mm;
  @bottom-center {
    content: counter(page);
    font-family: "Pyidaungsu", "Noto Sans Myanmar", sans-serif;
    font-size: 9pt;
    color: #78716c;
  }
}
@page :first {
  @bottom-center { content: none; }
}
@media print {
  .print-book { width: auto !important; max-width: none !important; }
}
`;

type PrintProfile = Awaited<ReturnType<typeof loadEligible>>[number];

async function loadEligible() {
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

// Group consecutive profiles (already sorted) under a heading —
// region for domestic, country for international.
function groupByHeading(
  profiles: PrintProfile[],
  headingOf: (p: PrintProfile) => string
): { heading: string; items: PrintProfile[] }[] {
  const groups: { heading: string; items: PrintProfile[] }[] = [];
  for (const p of profiles) {
    const heading = headingOf(p);
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.items.push(p);
    else groups.push({ heading, items: [p] });
  }
  return groups;
}

function Entry({ p }: { p: PrintProfile }) {
  const meta = dedupeAddressParts([
    p.degreeName,
    p.birthplace ? `မွေးဇာတိ: ${p.birthplace}` : null,
    p.batchYearDisplay && p.batchYearDisplay !== "မသတ်မှတ်"
      ? `ကျောင်းရောက်နှစ် ${p.batchYearDisplay}`
      : null,
  ]).join(" · ");
  const monasteryLine = dedupeAddressParts([
    p.dormitory !== "မသတ်မှတ်" ? p.dormitory : null,
    p.currentMonastery,
    p.currentRoleOrMonastery,
  ]).join(" · ");
  const addressLine = dedupeAddressParts(
    p.isDomestic
      ? [p.region, p.township, p.city, p.showWardPrint ? p.wardOrVillage : null]
      : [p.countryName, p.region, p.city, p.showWardPrint ? p.wardOrVillage : null]
  ).join("၊ ");

  return (
    <div className="break-inside-avoid border-b border-stone-300 py-[5pt]">
      <div className="text-[12.5pt] font-bold leading-[1.6]">
        <span className="text-[9.5pt] font-normal text-stone-500">[{p.alumniCode}]</span>{" "}
        {p.fullName}
      </div>
      {meta && <div className="text-[10.5pt] leading-[1.7] text-stone-600">{meta}</div>}
      {monasteryLine && <div className="text-[11pt] leading-[1.75]">{monasteryLine}</div>}
      {addressLine && <div className="text-[11pt] leading-[1.75]">{addressLine}</div>}
      {p.showPhonePrint && (
        <div className="text-[11.5pt] font-semibold leading-[1.75]">
          ဖုန်း: <span className="latin-nums">{decryptField(p.phonePrimaryEnc)}</span>
        </div>
      )}
    </div>
  );
}

function SectionDivider({ title, count }: { title: string; count: number }) {
  return (
    <div className="break-before-page break-after-page text-center" style={{ paddingTop: "42mm" }}>
      <div className="mx-auto w-16 border-t-2 border-amber-800" />
      <h2 className="mt-6 text-[19pt] font-bold leading-[1.7]">{title}</h2>
      <p className="mt-2 text-[12pt] text-stone-600">({count} ဦး)</p>
      <div className="mx-auto mt-6 w-16 border-t-2 border-amber-800" />
    </div>
  );
}

function EntryGroups({ groups }: { groups: { heading: string; items: PrintProfile[] }[] }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.heading}>
          <h3 className="mt-[10pt] break-after-avoid border-b-2 border-amber-800 pb-[2pt] text-[12.5pt] font-bold leading-[1.7] text-amber-900">
            {g.heading} <span className="text-[10pt] font-normal text-stone-500">({g.items.length} ဦး)</span>
          </h3>
          {g.items.map((p) => (
            <Entry key={p.id} p={p} />
          ))}
        </section>
      ))}
    </>
  );
}

export default async function AdminPrintBookPage() {
  const admin = await requireAdmin();
  if (!admin) {
    redirect("/login");
  }

  const eligible = await loadEligible();
  const domestic = eligible.filter((e) => e.isDomestic);
  const international = eligible.filter((e) => !e.isDomestic);
  const domesticGroups = groupByHeading(domestic, (p) => p.region || "အခြား");
  const internationalGroups = groupByHeading(international, (p) => p.countryName || "အခြား");

  return (
    <div className="print-book mx-auto w-[125mm] max-w-full bg-white px-6 py-8 text-stone-900 print:p-0">
      <style>{PRINT_CSS}</style>

      <div className="no-print mb-6 flex items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h1 className="text-lg font-bold">အိတ်ဆောင် လိပ်စာစာအုပ် (B6 — 125 × 176 mm)</h1>
          <p className="mt-1 text-xs leading-relaxed text-stone-500">
            Print dialog မှာ စာရွက်အရွယ် 125 × 176 mm ဖြစ်နေတာ စစ်ပါ၊ Margins ကို Default
            ထားပါ၊ ပြီးရင် Save as PDF ရွေးပါ။ ရလာတဲ့ PDF ကို ပုံနှိပ်ဆိုင်ကို ပေးရုံပါပဲ။
          </p>
        </div>
        <PrintTriggerButton />
      </div>

      {/* Cover page */}
      <div className="break-after-page text-center" style={{ paddingTop: "18mm" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo.png"
          alt="ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက် လိုဂို"
          className="mx-auto h-32 w-auto object-contain"
        />
        <h1 className="mt-6 text-[20pt] font-bold leading-[1.7]">
          ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက်
        </h1>
        <div className="mx-auto mt-5 w-20 border-t-2 border-amber-800" />
        <h2 className="mt-5 text-[17pt] font-semibold leading-[1.7]">
          ဗဟန်း-ညောင်တုန်းနွယ်ဖွား လိပ်စာစာအုပ်
        </h2>
        <p className="mt-4 text-[11.5pt] leading-[1.8] text-stone-600">
          ပြည်တွင်း {domestic.length} ဦး · ပြည်ပ {international.length} ဦး
          <br />
          စုစုပေါင်း {eligible.length} ဦး
        </p>
        <p className="mt-10 text-[10.5pt] text-stone-500">
          (ဗဟန်း-ညောင်တုန်းနွယ်ဖွားအတွက်သာ)
        </p>
      </div>

      {/* Part 1: Domestic */}
      <SectionDivider title="အပိုင်း (၁) — ပြည်တွင်း" count={domestic.length} />
      <EntryGroups groups={domesticGroups} />

      {/* Part 2: International */}
      <SectionDivider title="အပိုင်း (၂) — ပြည်ပ" count={international.length} />
      <EntryGroups groups={internationalGroups} />
    </div>
  );
}
