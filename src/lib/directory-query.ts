import { prisma } from "@/lib/prisma";
import { decryptField } from "@/lib/crypto";
import {
  buildSearchNameKey,
  maskPhone,
  normalizeMyanmarText,
  toWesternDigits,
} from "@/lib/myanmar-utils";
import { getHiddenContactIds } from "@/lib/hidden-contacts";
import { compareMyanmarNames, compareMyanmarText } from "@/lib/name-sort";

// One directory result as returned to the browser (and as passed to the
// server-rendered directory page). All values are JSON-plain so the
// object can travel from a server component to a client component.
export interface DirectoryItem {
  id: string;
  alumniCode: string;
  monkOrLay: string;
  fullName: string;
  formerName: string | null;
  birthplace: string;
  degreeName: string | null;
  batchYearDisplay: string;
  dormitory: string;
  stayPeriod: string | null;
  currentRoleOrMonastery: string;
  currentMonastery: string | null;
  messageToAlumni: string | null;
  photoUrl: string | null;
  countryCode: string;
  countryName: string;
  isDomestic: boolean;
  region: string | null;
  township: string | null;
  city: string;
  wardOrVillage: string | null;
  phoneDisplay: string | null;
  viber: string | null;
  telegram: string | null;
  email: string | null;
  facebook: string | null;
  lastConfirmedAt: string | null;
}

export interface DirectoryFilters {
  q?: string;
  batch?: string;
  dormitory?: string;
  // "" = all, "domestic" = ပြည်တွင်း, "international" = ပြည်ပ.
  scope?: string;
  region?: string;
  // "name" (default, Myanmar dictionary order) | "dormitory" | "year".
  sort?: string;
  // 1-based page for browsing (no search text): 50 per page.
  page?: number;
}

export interface DirectorySearchResult {
  results: DirectoryItem[];
  total: number;
  page: number;
  pageSize: number;
}

// The directory search, shared by GET /api/directory (live searches)
// and by the server-rendered /directory page (initial results, no
// filters). Callers handle auth/rate-limiting; this only queries.
export async function searchDirectory(
  filters: DirectoryFilters
): Promise<DirectorySearchResult> {
  const q = (filters.q || "").trim();
  const batchRaw = (filters.batch || "").trim();
  const dormitory = (filters.dormitory || "").trim();
  const scope = (filters.scope || "").trim();
  const region = (filters.region || "").trim();
  const sort = (filters.sort || "name").trim();
  // Browsing (no search text) pages at 50 per page (user request
  // 2026-12-25); a text search keeps the old 20-result cap.
  const pageSize = q ? 20 : 50;
  const page = Math.max(1, Math.floor(filters.page || 1));

  const normalizedQ = q ? buildSearchNameKey(q) : "";
  const batchDigits = batchRaw ? toWesternDigits(batchRaw).match(/\d{4}/) : null;
  const batchYearMm = batchDigits ? parseInt(batchDigits[0], 10) : null;

  // Web contacts are visible to every logged-in verified member — no
  // more contact requests. Only profiles the admin hid (hideContactsWeb)
  // stay masked/hidden. `omit` keeps this query working before `npx
  // prisma db push` adds the new column; the helper returns an empty
  // set in that window.
  // Run the two independent queries in parallel — one DB round-trip wave
  // instead of two sequential ones.
  const [hiddenIds, records] = await Promise.all([
    getHiddenContactIds(),
    prisma.alumniProfile.findMany({
      where: {
        profileStatus: "VERIFIED",
        ...(batchYearMm ? { batchYearMm } : {}),
        ...(dormitory ? { dormitory: { contains: normalizeMyanmarText(dormitory), mode: "insensitive" } } : {}),
        ...(scope === "domestic" ? { isDomestic: true } : {}),
        ...(scope === "international" ? { isDomestic: false } : {}),
        ...(region ? { region: { contains: normalizeMyanmarText(region), mode: "insensitive" } } : {}),
        ...(q
          ? {
              OR: [
                { normalizedName: { contains: normalizedQ, mode: "insensitive" } },
                { fullName: { contains: normalizeMyanmarText(q), mode: "insensitive" } },
                { formerName: { contains: normalizeMyanmarText(q), mode: "insensitive" } },
                { degreeName: { contains: normalizeMyanmarText(q), mode: "insensitive" } },
                { alumniCode: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      // Dictionary-order name sorting cannot be done in SQL, so fetch
      // the matching set (directory is under 1,000 members), sort in
      // JS below, then slice to the requested page.
      take: 1000,
      omit: { hideContactsWeb: true },
    }),
  ]);

  const sorted = [...records].sort((a, b) => {
    if (sort === "dormitory") {
      const byDorm = compareMyanmarText(a.dormitory || "", b.dormitory || "");
      if (byDorm !== 0) return byDorm;
    } else if (sort === "year") {
      const ya = a.batchYearMm ?? Number.MAX_SAFE_INTEGER;
      const yb = b.batchYearMm ?? Number.MAX_SAFE_INTEGER;
      if (ya !== yb) return ya - yb;
    }
    return compareMyanmarNames(a.fullName, b.fullName);
  });

  const total = sorted.length;
  const pageItems = sorted.slice((page - 1) * pageSize, page * pageSize);
  const results = pageItems.map((r) => {
    const hidden = hiddenIds.has(r.id);
    const rawPhone = decryptField(r.phonePrimaryEnc);

    return {
      id: r.id,
      alumniCode: r.alumniCode,
      monkOrLay: r.monkOrLay,
      fullName: r.fullName,
      formerName: r.formerName,
      birthplace: r.birthplace,
      degreeName: r.degreeName,
      batchYearDisplay: r.batchYearDisplay,
      dormitory: r.dormitory,
      stayPeriod: r.stayPeriod,
      currentRoleOrMonastery: r.currentRoleOrMonastery,
      currentMonastery: r.currentMonastery,
      messageToAlumni: r.messageToAlumni,
      photoUrl: r.photoUrl,
      countryCode: r.countryCode,
      countryName: r.countryName,
      isDomestic: r.isDomestic,
      region: r.region,
      township: r.township,
      city: r.city,
      wardOrVillage: r.showWardWeb ? r.wardOrVillage : null,
      phoneDisplay: hidden ? (rawPhone ? maskPhone(rawPhone) : null) : rawPhone,
      viber: hidden ? null : decryptField(r.viberEnc),
      telegram: hidden ? null : decryptField(r.telegramEnc),
      email: hidden ? null : decryptField(r.emailEnc),
      facebook: hidden ? null : decryptField(r.facebookEnc),
      lastConfirmedAt: r.lastConfirmedAt ? r.lastConfirmedAt.toISOString() : null,
    };
  });
  return { results, total, page, pageSize };
}
