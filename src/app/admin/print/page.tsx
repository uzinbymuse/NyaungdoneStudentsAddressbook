import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { decryptField } from "@/lib/crypto";
import { loadPrintEligible, type PrintProfile } from "@/lib/print-eligible";
import { buildEntryLines, groupByHeading } from "@/lib/address-book";
import { nameLetterHeading } from "@/lib/name-sort";
import { buildNameIndex, type NameIndexGroup } from "@/lib/book-index";
import { PrintTriggerButton } from "@/components/PrintTriggerButton";

export const instant = false;

// Pocket print book — B6 trim (125 × 176 mm), chosen by the admin
// 2026-12-18 for easy carrying. The @page rules below make the
// browser's Save-as-PDF come out at exact B6 size with page numbers;
// the print shop prints from that PDF. An editable Word (.docx) of
// the same book downloads from /api/admin/print-docx. Layout: cover
// page, section divider pages (ပြည်တွင်း / ပြည်ပ), entries in Myanmar
// dictionary name order under letter headings (user decision
// 2026-12-25) so a name can be found like in a dictionary, one
// column, 11pt body for older readers, then back indexes by
// region/country and by dormitory (names only). Per-section running
// headers are not possible in browser CSS print, so the letter
// subheadings carry the navigation instead.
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
/* Running head by page parity, like a bound book: even (left/verso)
   pages carry the jubilee line at the left, odd (right/recto)
   pages carry the alumni line at the right. */
@page :left {
  @top-left {
    content: "ပတ္တမြားရတု အထိမ်းအမှတ်";
    font-family: "Pyidaungsu", "Noto Sans Myanmar", sans-serif;
    font-size: 9pt;
    color: #78716c;
    vertical-align: bottom;
    padding-bottom: 3mm;
  }
}
@page :right {
  @top-right {
    content: "ဗဟန်း-ညောင်တုန်းနွယ်ဖွားများ";
    font-family: "Pyidaungsu", "Noto Sans Myanmar", sans-serif;
    font-size: 9pt;
    color: #78716c;
    vertical-align: bottom;
    padding-bottom: 3mm;
  }
}
@page :first {
  @top-left { content: none; }
  @top-right { content: none; }
  @bottom-center { content: none; }
}
@media print {
  .print-book { width: auto !important; max-width: none !important; }
}
`;

function Entry({ p }: { p: PrintProfile }) {
  const e = buildEntryLines(p, p.showPhonePrint ? decryptField(p.phonePrimaryEnc) : null);
  return (
    <div className="break-inside-avoid border-b border-stone-300 py-[5pt]">
      <div className="text-[11pt] leading-[1.75]">
        - <span className="text-[12pt] font-bold">{e.name}</span>
        {e.detailLine ? ` ${e.detailLine}` : ""}
      </div>
      {e.monasteryLine && <div className="text-[11pt] leading-[1.75]">{e.monasteryLine}</div>}
      {(e.addressLine || e.phone) && (
        <div className="text-[11pt] leading-[1.75]">
          {e.addressLine}
          {e.addressLine && e.phone ? "၊ " : ""}
          {e.phone && (
            <span className="text-[11.5pt] font-semibold">
              ဖုန်း: <span className="latin-nums">{e.phone}</span>
            </span>
          )}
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

interface EntryGroup {
  heading: string;
  items: PrintProfile[];
  // Letter subheadings inside the group (region order).
  subgroups?: { heading: string; items: PrintProfile[] }[];
}

function EntryGroups({ groups }: { groups: EntryGroup[] }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.heading}>
          <h3 className="mt-[10pt] break-after-avoid border-b-2 border-amber-800 pb-[2pt] text-[12.5pt] font-bold leading-[1.7] text-amber-900">
            {g.heading} <span className="text-[10pt] font-normal text-stone-500">({g.items.length} ဦး)</span>
          </h3>
          {g.subgroups && g.subgroups.length > 0
            ? g.subgroups.map((sub) => (
                <div key={sub.heading}>
                  <h4 className="mt-[8pt] break-after-avoid text-[11pt] font-bold leading-[1.7] text-amber-800">
                    {sub.heading}{" "}
                    <span className="text-[9.5pt] font-normal text-stone-500">
                      ({sub.items.length} ဦး)
                    </span>
                  </h4>
                  {sub.items.map((p) => (
                    <Entry key={p.id} p={p} />
                  ))}
                </div>
              ))
            : g.items.map((p) => <Entry key={p.id} p={p} />)}
        </section>
      ))}
    </>
  );
}

// Back-of-book name index (names only): browse by place or dormitory,
// then find the full entry in the dictionary-order main sections.
function IndexSection({ title, groups }: { title: string; groups: NameIndexGroup[] }) {
  return (
    <div className="break-before-page">
      <h2 className="text-center text-[15pt] font-bold leading-[1.7]">{title}</h2>
      {groups.map((g) => (
        <section key={g.heading}>
          <h3 className="mt-[10pt] break-after-avoid border-b border-amber-800 pb-[2pt] text-[11.5pt] font-bold leading-[1.7] text-amber-900">
            {g.heading} <span className="text-[9.5pt] font-normal text-stone-500">({g.names.length} ဦး)</span>
          </h3>
          <p className="mt-[3pt] text-[10.5pt] leading-[1.9]">{g.names.join("၊ ")}</p>
        </section>
      ))}
    </div>
  );
}

export default async function AdminPrintBookPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string }>;
}) {
  const { sort: sortParam } = await searchParams;
  const sort =
    sortParam === "region" || sortParam === "region-letter" ? sortParam : "name";
  const admin = await requireAdmin();
  if (!admin) {
    redirect("/login");
  }

  const eligible = await loadPrintEligible(sort);
  const domestic = eligible.filter((e) => e.isDomestic);
  const international = eligible.filter((e) => !e.isDomestic);
  const withLetterSubgroups = (groups: { heading: string; items: PrintProfile[] }[]) =>
    groups.map((g) => ({
      ...g,
      subgroups: groupByHeading(g.items, (p) => nameLetterHeading(p.fullName)),
    }));
  const domesticGroups =
    sort === "name"
      ? groupByHeading(domestic, (p) => nameLetterHeading(p.fullName))
      : sort === "region-letter"
        ? withLetterSubgroups(groupByHeading(domestic, (p) => p.region || "အခြား"))
        : groupByHeading(domestic, (p) => p.region || "အခြား");
  const internationalGroups =
    sort === "name"
      ? groupByHeading(international, (p) => nameLetterHeading(p.fullName))
      : sort === "region-letter"
        ? withLetterSubgroups(
            groupByHeading(international, (p) => p.countryName || "အခြား")
          )
        : groupByHeading(international, (p) => p.countryName || "အခြား");
  const placeIndex = buildNameIndex(eligible, (p) =>
    p.isDomestic ? p.region || "အခြား" : p.countryName || "အခြား"
  );
  const dormitoryIndex = buildNameIndex(eligible, (p) => p.dormitory || "အခြား");

  return (
    <div className="print-book mx-auto w-[125mm] max-w-full bg-white px-6 py-8 text-stone-900 print:p-0">
      <style>{PRINT_CSS}</style>

      {/* Watermark like the webapp's: faint centered logo. Fixed
          positioning repeats it on every printed page. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/2 z-0 w-[78mm] max-w-[80vw] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.06]"
        style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
      />

      <div className="relative z-10">
      <div className="no-print mb-6 border-b border-stone-200 pb-4">
        <h1 className="text-lg font-bold">အိတ်ဆောင် လိပ်စာစာအုပ် (B6 — 125 × 176 mm)</h1>
        <p className="mt-1 text-xs leading-relaxed text-stone-500">
          Print dialog မှာ စာရွက်အရွယ် 125 × 176 mm ဖြစ်နေတာ စစ်ပါ၊ Margins ကို Default
          ထားပါ၊ ပြီးရင် Save as PDF ရွေးပါ။ ရလာတဲ့ PDF ကို ပုံနှိပ်ဆိုင်ကို ပေးရုံပါပဲ။
          ပြင်ဆင်ချင်ရင် Word ဖိုင်ကို download ဆွဲပြီး edit လုပ်လို့လည်း ရပါတယ်။
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-stone-600">စဉ်ပုံစံ:</span>
          <a
            href="/admin/print?sort=name"
            className={
              sort === "name"
                ? "rounded-xl bg-amber-800 px-4 py-2 text-sm font-bold text-white"
                : "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            }
          >
            အက္ခရာအစဉ်
          </a>
          <a
            href="/admin/print?sort=region"
            className={
              sort === "region"
                ? "rounded-xl bg-amber-800 px-4 py-2 text-sm font-bold text-white"
                : "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            }
          >
            တိုင်းအစဉ်
          </a>
          <a
            href="/admin/print?sort=region-letter"
            className={
              sort === "region-letter"
                ? "rounded-xl bg-amber-800 px-4 py-2 text-sm font-bold text-white"
                : "rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            }
          >
            တိုင်း+အက္ခရာအစဉ်
          </a>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <PrintTriggerButton />
          <a
            href={`/api/admin/print-docx?sort=${sort}`}
            download
            className="inline-flex items-center gap-2 rounded-xl border border-amber-800 px-5 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-50"
          >
            Word (.docx) Download
          </a>
        </div>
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

      {/* Back indexes (names only) */}
      <IndexSection title="အညွှန်း — တိုင်း / နိုင်ငံအလိုက်" groups={placeIndex} />
      <IndexSection title="အညွှန်း — ကျောင်းဆောင်အလိုက်" groups={dormitoryIndex} />

      {/* Closing note: suggestions to the admin */}
      <div className="break-before-page text-center" style={{ paddingTop: "55mm" }}>
        <p className="mx-auto max-w-[85mm] text-[11pt] leading-[1.9] text-stone-700">
          Web စာရင်း (သို့) Print လိပ်စာစာအုပ်အတွက် အကြံပေးရန်၊ လိုအပ်ချက်
          အသိပေးရန် ရှိပါက Admin ထံ Telegram @upanna သို့ ဆက်သွယ်ပေးပါ။
        </p>
      </div>
      </div>
    </div>
  );
}
