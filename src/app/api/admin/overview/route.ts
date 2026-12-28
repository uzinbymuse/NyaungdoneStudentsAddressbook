import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { decryptField, hmacLookup } from "@/lib/crypto";
import { getHiddenContactIds } from "@/lib/hidden-contacts";
import {
  buildSearchNameKey,
  normalizeMyanmarText,
  normalizePhoneForHash,
  toWesternDigits,
} from "@/lib/myanmar-utils";

const PAGE_SIZE = 50;

// List tabs that page through the directory. Other tabs (corrections,
// print, logs, …) do not paginate here.
const LIST_TABS = ["PENDING", "ALL", "DUPLICATES"] as const;
type ListTab = (typeof LIST_TABS)[number];

export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;

  // Single-record fetch (used by the "ပြင်ဆင်မည်" button on the CHANGES
  // tab, so it can open the edit modal for a record that may not be on
  // the currently loaded page).
  const alumniId = sp.get("alumniId");
  if (alumniId) {
    const row = await prisma.alumniProfile.findUnique({
      where: { id: alumniId },
      include: {
        consents: { where: { consentType: "BOOK_PUBLICATION" }, select: { granted: true } },
      },
      omit: { hideContactsWeb: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const hiddenIds = await getHiddenContactIds();
    return NextResponse.json({ alumni: mapProfile(row, hiddenIds.has(row.id), false) });
  }

  const tabRaw = sp.get("tab") || "ALL";
  const tab: ListTab = (LIST_TABS as readonly string[]).includes(tabRaw)
    ? (tabRaw as ListTab)
    : "ALL";
  const page = Math.max(1, parseInt(sp.get("page") || "1", 10) || 1);
  const q = (sp.get("q") || "").trim();

  // Lightweight pass over every (non-merged) profile — only tiny columns,
  // no decrypt, no consents join — to compute stats, duplicates and
  // per-dormitory usage cheaply.
  const [lite, corrections, auditLogs, hiddenIds, selfEditLogs] = await Promise.all([
    prisma.alumniProfile.findMany({
      where: { profileStatus: { not: "MERGED" } },
      select: {
        id: true,
        userId: true,
        alumniCode: true,
        fullName: true,
        normalizedName: true,
        phoneLookupHash: true,
        profileStatus: true,
        isDomestic: true,
        dormitory: true,
      },
    }),
    prisma.correctionRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      include: { alumni: { select: { alumniCode: true, fullName: true } } },
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    getHiddenContactIds(),
    prisma.auditLog.findMany({
      where: { action: "PROFILE_SELF_UPDATED" },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  // Duplicate detection by normalizedName or phoneLookupHash.
  const seenName = new Set<string>();
  const seenPhone = new Set<string>();
  const dupName = new Set<string>();
  const dupPhone = new Set<string>();
  for (const p of lite) {
    if (p.normalizedName) {
      if (seenName.has(p.normalizedName)) dupName.add(p.normalizedName);
      seenName.add(p.normalizedName);
    }
    if (p.phoneLookupHash) {
      if (seenPhone.has(p.phoneLookupHash)) dupPhone.add(p.phoneLookupHash);
      seenPhone.add(p.phoneLookupHash);
    }
  }
  // A profile the admin already verified keeps no NAME-duplicate
  // warning: approval means the admin reviewed it and decided it is a
  // distinct person (same name is common). The name/phone still counts
  // for detection, so a PENDING profile matching a VERIFIED one is
  // still flagged. A SHARED PHONE is different: two profiles on one
  // phone number are always shown (see phoneDuplicateWith below), even
  // VERIFIED ones, so the admin can review and delete the one that
  // should not be there.
  const duplicateIds = new Set<string>();
  for (const p of lite) {
    if (p.profileStatus === "VERIFIED") continue;
    // Name only: a shared phone has its own badge below
    // ("ဖုန်းနံပါတ် တူနေသည် (ND-XXXX)"), and registration now blocks
    // duplicate phones outright (2026-12-28), so this warning means
    // "same name exists" — common and usually a different person.
    if (p.normalizedName && dupName.has(p.normalizedName)) {
      duplicateIds.add(p.id);
    }
  }

  // Phone duplicates, any status: profile id -> the alumni codes of the
  // OTHER non-merged profiles sharing the same phoneLookupHash. Shown
  // on the row as "ဖုန်းနံပါတ် တူနေသည် (ND-XXXX)" so the admin can
  // review and delete the wrong one.
  const phoneDuplicateWith = new Map<string, string[]>();
  const byPhone = new Map<string, (typeof lite)[number][]>();
  for (const p of lite) {
    if (!p.phoneLookupHash) continue;
    const group = byPhone.get(p.phoneLookupHash) || [];
    group.push(p);
    byPhone.set(p.phoneLookupHash, group);
  }
  for (const group of byPhone.values()) {
    if (group.length < 2) continue;
    for (const p of group) {
      phoneDuplicateWith.set(
        p.id,
        group.filter((o) => o.id !== p.id).map((o) => o.alumniCode)
      );
    }
  }
  // The Duplicates tab lists name/phone warnings (non-VERIFIED) plus
  // every phone duplicate, whatever its status.
  const duplicatesTabIds = new Set([...duplicateIds, ...phoneDuplicateWith.keys()]);

  const dormitoryUsage: Record<string, number> = {};
  for (const p of lite) {
    dormitoryUsage[p.dormitory] = (dormitoryUsage[p.dormitory] ?? 0) + 1;
  }

  const stats = {
    total: lite.length,
    verified: lite.filter((p) => p.profileStatus === "VERIFIED").length,
    pending: lite.filter((p) => p.profileStatus === "PENDING").length,
    domestic: lite.filter((p) => p.isDomestic && p.profileStatus === "VERIFIED").length,
    international: lite.filter((p) => !p.isDomestic && p.profileStatus === "VERIFIED").length,
    pendingCorrections: corrections.length,
    duplicateCount: duplicatesTabIds.size,
  };

  // Filter + count for the requested tab.
  let where: Prisma.AlumniProfileWhereInput;
  let listTotal: number;
  if (q) {
    // Admin search: name (Myanmar-normalized, so Zawgyi/Unicode typing
    // both match), former name, birthplace, alumni code — and an exact
    // phone number (hashed, so 09... and +959... spellings match).
    // Searches ALL non-merged profiles whatever tab is open, so the
    // admin finds the row to edit without guessing its status.
    const normalizedQ = buildSearchNameKey(q);
    const digits = toWesternDigits(q).replace(/[^0-9]/g, "");
    const phoneHash = digits.length >= 6 ? hmacLookup(normalizePhoneForHash(digits)) : null;
    where = {
      profileStatus: { not: "MERGED" },
      OR: [
        ...(normalizedQ
          ? [{ normalizedName: { contains: normalizedQ, mode: "insensitive" as const } }]
          : []),
        { fullName: { contains: normalizeMyanmarText(q), mode: "insensitive" as const } },
        { formerName: { contains: normalizeMyanmarText(q), mode: "insensitive" as const } },
        { birthplace: { contains: normalizeMyanmarText(q), mode: "insensitive" as const } },
        { alumniCode: { contains: q, mode: "insensitive" as const } },
        ...(phoneHash ? [{ phoneLookupHash: phoneHash }] : []),
      ],
    };
    listTotal = await prisma.alumniProfile.count({ where });
  } else if (tab === "PENDING") {
    where = { profileStatus: "PENDING" };
    listTotal = stats.pending;
  } else if (tab === "DUPLICATES") {
    where = { id: { in: [...duplicatesTabIds] } };
    listTotal = duplicatesTabIds.size;
  } else {
    where = { profileStatus: { not: "MERGED" } };
    listTotal = stats.total;
  }

  const pageRows = await prisma.alumniProfile.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    include: {
      consents: { where: { consentType: "BOOK_PUBLICATION" }, select: { granted: true } },
    },
    omit: { hideContactsWeb: true },
  });

  const alumniList = pageRows.map((p) =>
    mapProfile(p, hiddenIds.has(p.id), duplicateIds.has(p.id), phoneDuplicateWith.get(p.id) || [])
  );

  const byUserId = new Map<string, (typeof lite)[number]>();
  for (const p of lite) {
    if (p.userId) byUserId.set(p.userId, p);
  }

  // Members' direct self-edits (Tier 1): who, when, and old -> new per
  // field. Actor is matched to the profile by userId in O(1).
  const selfEdits = selfEditLogs.map((l) => {
    const p = l.actorId ? byUserId.get(l.actorId) : undefined;
    const details = (l.details || {}) as {
      changes?: Array<{ field: string; label: string; old: string; new: string }>;
    };
    return {
      id: l.id,
      createdAt: l.createdAt,
      alumniId: l.targetId,
      alumniCode: p?.alumniCode || "",
      fullName: p?.fullName || "",
      changes: details.changes || [],
    };
  });

  return NextResponse.json({
    stats,
    alumniList,
    corrections,
    auditLogs,
    selfEdits,
    dormitoryUsage,
    listTotal,
    page,
    pageSize: PAGE_SIZE,
    tab,
  });
}

type PageRow = Prisma.AlumniProfileGetPayload<{
  include: { consents: { select: { granted: true } } };
  omit: { hideContactsWeb: true };
}>;

function mapProfile(p: PageRow, hidden: boolean, isDuplicate: boolean, phoneDuplicateWith: string[] = []) {
  return {
    id: p.id,
    userId: p.userId,
    alumniCode: p.alumniCode,
    monkOrLay: p.monkOrLay,
    fullName: p.fullName,
    formerName: p.formerName,
    birthplace: p.birthplace,
    degreeName: p.degreeName,
    batchYearDisplay: p.batchYearDisplay,
    batchYearMm: p.batchYearMm,
    batchYearApprox: p.batchYearApprox,
    dormitory: p.dormitory,
    stayPeriod: p.stayPeriod,
    currentRoleOrMonastery: p.currentRoleOrMonastery,
    currentMonastery: p.currentMonastery,
    messageToAlumni: p.messageToAlumni,
    countryCode: p.countryCode,
    countryName: p.countryName,
    isDomestic: p.isDomestic,
    region: p.region,
    township: p.township,
    city: p.city,
    wardOrVillage: p.wardOrVillage,
    phonePrimary: decryptField(p.phonePrimaryEnc),
    phoneSecondary: decryptField(p.phoneSecondaryEnc),
    viber: decryptField(p.viberEnc),
    telegram: decryptField(p.telegramEnc),
    email: decryptField(p.emailEnc),
    facebook: decryptField(p.facebookEnc),
    hideContactsWeb: hidden,
    showWardWeb: p.showWardWeb,
    showPhonePrint: p.showPhonePrint,
    showWardPrint: p.showWardPrint,
    bookConsent: p.consents[0]?.granted ?? false,
    adminNote: p.adminNote,
    referrerName: p.referrerName,
    bestContactTime: p.bestContactTime,
    printExclusionNote: p.printExclusionNote,
    profileStatus: p.profileStatus,
    isPotentialDuplicate: isDuplicate,
    phoneDuplicateWith,
    createdAt: p.createdAt,
  };
}
