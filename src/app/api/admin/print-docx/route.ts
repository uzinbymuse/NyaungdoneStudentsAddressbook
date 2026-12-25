import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { decryptField } from "@/lib/crypto";
import { loadPrintEligible } from "@/lib/print-eligible";
import { buildAddressBookDocx, buildEntryLines, groupByHeading } from "@/lib/address-book";
import { nameLetterHeading } from "@/lib/name-sort";
import { buildNameIndex } from "@/lib/book-index";

// Editable Word (.docx) of the B6 pocket address book — same people,
// order and fields as /admin/print. Admin-only: the file contains
// decrypted phone numbers.
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const sortParam = req.nextUrl.searchParams.get("sort");
  const sort =
    sortParam === "region" || sortParam === "region-letter" ? sortParam : "name";
  const eligible = await loadPrintEligible(sort);
  const domestic = eligible.filter((e) => e.isDomestic);
  const international = eligible.filter((e) => !e.isDomestic);

  const toEntries = (profiles: typeof eligible) =>
    profiles.map((p) =>
      buildEntryLines(p, p.showPhonePrint ? decryptField(p.phonePrimaryEnc) : null)
    );
  const toGroups = (
    profiles: typeof eligible,
    headingOf: (p: (typeof eligible)[number]) => string,
    withLetterSubgroups = false
  ) =>
    groupByHeading(profiles, headingOf).map((g) => ({
      heading: g.heading,
      entries: toEntries(g.items),
      ...(withLetterSubgroups
        ? {
            subgroups: groupByHeading(g.items, (p) => nameLetterHeading(p.fullName)).map(
              (sub) => ({ heading: sub.heading, entries: toEntries(sub.items) })
            ),
          }
        : {}),
    }));

  // Cover logo from our own static assets; the book still generates
  // without it if the fetch fails.
  let logoPng: Buffer | null = null;
  try {
    const res = await fetch(new URL("/logo.png", req.url));
    if (res.ok) logoPng = Buffer.from(await res.arrayBuffer());
  } catch {
    logoPng = null;
  }

  const docx = buildAddressBookDocx({
    domesticGroups:
      sort === "name"
        ? toGroups(domestic, (p) => nameLetterHeading(p.fullName))
        : toGroups(domestic, (p) => p.region || "အခြား", sort === "region-letter"),
    internationalGroups:
      sort === "name"
        ? toGroups(international, (p) => nameLetterHeading(p.fullName))
        : toGroups(
            international,
            (p) => p.countryName || "အခြား",
            sort === "region-letter"
          ),
    domesticCount: domestic.length,
    internationalCount: international.length,
    indexes: [
      {
        title: "အညွှန်း — တိုင်း / နိုင်ငံအလိုက်",
        groups: buildNameIndex(eligible, (p) =>
          p.isDomestic ? p.region || "အခြား" : p.countryName || "အခြား"
        ),
      },
      {
        title: "အညွှန်း — ကျောင်းဆောင်အလိုက်",
        groups: buildNameIndex(eligible, (p) => p.dormitory || "အခြား"),
      },
    ],
    logoPng,
  });

  return new NextResponse(new Uint8Array(docx), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": 'attachment; filename="nyaungdon-address-book-b6.docx"',
    },
  });
}
