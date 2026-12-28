import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { decryptField } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";
import {
  buildDuplicatePairs,
  pairKey,
  type PairProfile,
} from "@/lib/duplicate-pairs";

// Admin "စစ်ဆေးရန်" tab: candidate pairs of the same person filled
// twice, for eyeball review. "မတူဘူး" decisions are stored in
// DuplicateReview so the pair is not shown again. Deleting one side
// reuses the existing DELETE_ALUMNI action.

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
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
  const profiles: PairProfile[] = rows.map((r) => ({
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

  // Table may not exist until the admin runs `prisma db push`.
  let reviewedDifferent = new Set<string>();
  let reviewTableReady = true;
  try {
    const reviews = await prisma.duplicateReview.findMany({
      select: { profileAId: true, profileBId: true },
    });
    reviewedDifferent = new Set(
      reviews.map((r) => pairKey(r.profileAId, r.profileBId))
    );
  } catch {
    reviewTableReady = false;
  }

  const pairs = buildDuplicatePairs(profiles, reviewedDifferent);
  return NextResponse.json({ pairs, reviewTableReady });
}

export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  if (body.action !== "MARK_DIFFERENT") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const aId = String(body.aId || "");
  const bId = String(body.bId || "");
  if (!aId || !bId || aId === bId) {
    return NextResponse.json({ error: "Invalid pair" }, { status: 400 });
  }
  const [profileAId, profileBId] = aId < bId ? [aId, bId] : [bId, aId];
  try {
    await prisma.duplicateReview.upsert({
      where: { profileAId_profileBId: { profileAId, profileBId } },
      create: { profileAId, profileBId },
      update: {},
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "မှတ်လို့မရသေးပါ — PC မှာ npx prisma db push အရင် run ပေးပါ။",
      },
      { status: 500 }
    );
  }
  await logAudit({
    actorId: session.userId,
    action: "DUPLICATE_MARKED_DIFFERENT",
    targetType: "AlumniProfile",
    targetId: profileAId,
    details: { otherProfileId: profileBId },
  });
  return NextResponse.json({ ok: true });
}
