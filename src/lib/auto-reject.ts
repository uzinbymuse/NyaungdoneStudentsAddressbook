import { prisma } from "./prisma";
import { decryptField } from "./crypto";
import { logAudit } from "./audit";
import { buildDuplicatePairs, type PairProfile } from "./duplicate-pairs";

// Admin rule 2026-12-30: a pair matching name + phone 1-2 digits off
// + dormitory + current monastery + township is the same person
// filled twice. The later entry goes to REJECTED (record kept).
// A later entry the admin already VERIFIED is left for manual review.

export interface AutoRejected {
  alumniCode: string;
  fullName: string;
  keptCode: string;
}

export async function loadPairProfiles(): Promise<PairProfile[]> {
  const rows = await prisma.alumniProfile.findMany({
    where: { profileStatus: { notIn: ["MERGED", "REJECTED"] } },
    select: {
      id: true,
      alumniCode: true,
      fullName: true,
      birthplace: true,
      dormitory: true,
      batchYearDisplay: true,
      currentMonastery: true,
      township: true,
      city: true,
      region: true,
      phonePrimaryEnc: true,
      profileStatus: true,
      adminNote: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    alumniCode: r.alumniCode,
    fullName: r.fullName,
    birthplace: r.birthplace,
    dormitory: r.dormitory,
    batchYearDisplay: r.batchYearDisplay,
    currentMonastery: r.currentMonastery,
    township: r.township,
    city: r.city,
    region: r.region,
    phone: decryptField(r.phonePrimaryEnc),
    profileStatus: r.profileStatus,
    adminNote: r.adminNote,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function autoRejectSweep(
  actorId: string | null
): Promise<AutoRejected[]> {
  const profiles = await loadPairProfiles();
  const pairs = buildDuplicatePairs(profiles, new Set()).filter(
    (p) => p.autoReject
  );
  const rejected: AutoRejected[] = [];
  const done = new Set<string>();
  for (const pair of pairs) {
    const [earlier, later] =
      pair.a.createdAt <= pair.b.createdAt
        ? [pair.a, pair.b]
        : [pair.b, pair.a];
    if (done.has(later.id) || done.has(earlier.id)) continue;
    // Verified-later exemption (and its friend-filled exception)
    // is decided in buildDuplicatePairs' autoReject flag.
    await prisma.alumniProfile.update({
      where: { id: later.id },
      data: { profileStatus: "REJECTED" },
    });
    done.add(later.id);
    rejected.push({
      alumniCode: later.alumniCode,
      fullName: later.fullName,
      keptCode: earlier.alumniCode,
    });
    await logAudit({
      actorId,
      action: "AUTO_REJECTED_DUPLICATE",
      targetType: "AlumniProfile",
      targetId: later.id,
      details: {
        alumniCode: later.alumniCode,
        keptCode: earlier.alumniCode,
        reasons: pair.reasons,
      },
    });
  }
  return rejected;
}
