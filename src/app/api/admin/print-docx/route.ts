import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { decryptField } from "@/lib/crypto";
import { loadPrintEligible } from "@/lib/print-eligible";
import { buildAddressBookDocx, buildEntryLines, groupByHeading } from "@/lib/address-book";

// Editable Word (.docx) of the B6 pocket address book — same people,
// order and fields as /admin/print. Admin-only: the file contains
// decrypted phone numbers.
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const eligible = await loadPrintEligible();
  const domestic = eligible.filter((e) => e.isDomestic);
  const international = eligible.filter((e) => !e.isDomestic);

  const toGroups = (
    profiles: typeof eligible,
    headingOf: (p: (typeof eligible)[number]) => string
  ) =>
    groupByHeading(profiles, headingOf).map((g) => ({
      heading: g.heading,
      entries: g.items.map((p) =>
        buildEntryLines(p, p.showPhonePrint ? decryptField(p.phonePrimaryEnc) : null)
      ),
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
    domesticGroups: toGroups(domestic, (p) => p.region || "အခြား"),
    internationalGroups: toGroups(international, (p) => p.countryName || "အခြား"),
    domesticCount: domestic.length,
    internationalCount: international.length,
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
