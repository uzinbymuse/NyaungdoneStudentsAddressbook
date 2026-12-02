// Admin adds ONE member directly (for alumni who cannot fill the form
// themselves). Same outcome as the Excel import confirm step: the member
// is created VERIFIED at once (no separate approval), with a temporary
// login PIN the member must change on first login.
//
// The temp PIN is derived from the phone number — its last 3 digits,
// twice (e.g. phone ...456 -> PIN 456456) — so the admin only has to tell
// the person one easy rule instead of inventing and remembering a PIN.
// The PIN is never stored or logged in plain text (only its bcrypt hash);
// the plain PIN is returned once in the response so the admin can tell
// the member. First-login PIN change + 60-day expiry bound the risk:
// until the member changes it, anyone who knows the phone number could
// guess the PIN, so the member should log in and change it promptly.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { encryptField } from "@/lib/crypto";
import {
  IMPORT_COLUMNS,
  TEMP_PIN_VALIDITY_DAYS,
  validateRow,
  type ValidImportRow,
} from "@/lib/excel-import";
import { normalizePhoneForHash } from "@/lib/myanmar-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

function nextAlumniCode(lastCode: string | null): string {
  const match = lastCode?.match(/ND-(\d+)/);
  const num = (match ? parseInt(match[1], 10) : 0) + 1;
  return `ND-${String(num).padStart(4, "0")}`;
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const rl = checkRateLimit(`add-member:${admin.userId}`, 10, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `ကြိုးစားမှု များနေပါသည်။ ${rl.retryAfterSeconds} စက္ကန့်အကြာမှ ပြန်ကြိုးစားပါ။` },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "ပေးပို့မှု မမှန်ပါ။" }, { status: 400 });
  }

  // Same validation as one Excel import row (same required fields,
  // same country/phone rules). Keys are the IMPORT_COLUMNS keys.
  const raw: Record<string, string> = {};
  for (const col of IMPORT_COLUMNS) {
    const v = body[col.key];
    raw[col.key] = typeof v === "string" ? v.trim() : "";
  }
  const result = validateRow(2, raw);
  if (result.status !== "ok" || !result.data) {
    return NextResponse.json(
      { error: result.errors.join(" ") || "အချက်အလက် မမှန်ပါ။", errors: result.errors },
      { status: 400 }
    );
  }
  const data = result.data as ValidImportRow;

  // Duplicate check: same as the Excel import (phone hash in both
  // tables, email in User).
  const [phoneUsers, phoneProfiles] = await Promise.all([
    prisma.user.findMany({
      where: { loginPhoneHash: data.phoneLookupHash },
      select: { profile: { select: { alumniCode: true } } },
    }),
    prisma.alumniProfile.findMany({
      where: { phoneLookupHash: data.phoneLookupHash },
      select: { alumniCode: true },
    }),
  ]);
  const existingCode =
    phoneUsers[0]?.profile?.alumniCode || phoneProfiles[0]?.alumniCode;
  if (existingCode) {
    return NextResponse.json(
      { error: `ဤဖုန်းနံပါတ်ဖြင့် စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည် (${existingCode})` },
      { status: 409 }
    );
  }
  if (data.email) {
    const emailUser = await prisma.user.findFirst({
      where: { loginEmail: data.email },
      select: { id: true },
    });
    if (emailUser) {
      return NextResponse.json(
        { error: "ဤအီးမေးလ်ဖြင့် စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည်။" },
        { status: 409 }
      );
    }
  }

  // Temp PIN: last 3 digits of the phone number, twice.
  const digits = normalizePhoneForHash(data.phonePrimary);
  const last3 = digits.slice(-3);
  const tempPin = last3 + last3;

  const tempPinHash = await hashPassword(tempPin);
  const expiresAt = new Date(Date.now() + TEMP_PIN_VALIDITY_DAYS * 86400000);
  const lastProfile = await prisma.alumniProfile.findFirst({
    orderBy: { alumniCode: "desc" },
    select: { alumniCode: true },
  });
  const alumniCode = nextAlumniCode(lastProfile?.alumniCode || null);

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          loginPhoneHash: data.phoneLookupHash,
          loginEmail: data.email,
          passwordHash: tempPinHash,
          passwordIsTemporary: true,
          tempPasswordExpiresAt: expiresAt,
          role: "MEMBER",
          accountStatus: "ACTIVE",
        },
      });
      await tx.alumniProfile.create({
        data: {
          userId: user.id,
          alumniCode,
          monkOrLay: data.monkOrLay,
          fullName: data.fullName,
          normalizedName: data.normalizedName,
          birthplace: data.birthplace,
          degreeName: data.degreeName,
          batchYearMm: data.batchYearMm,
          batchYearDisplay: data.batchYearDisplay,
          dormitory: data.dormitory,
          currentMonastery: data.currentMonastery,
          currentRoleOrMonastery: data.currentRoleOrMonastery,
          countryCode: data.countryCode,
          countryName: data.countryName,
          isDomestic: data.isDomestic,
          region: data.region,
          township: data.township,
          city: data.city,
          wardOrVillage: data.wardOrVillage,
          phonePrimaryEnc: encryptField(data.phonePrimary)!,
          phoneLookupHash: data.phoneLookupHash,
          phoneSecondaryEnc: encryptField(data.phoneSecondary),
          viberEnc: encryptField(data.viber),
          telegramEnc: encryptField(data.telegram),
          emailEnc: encryptField(data.email),
          facebookEnc: encryptField(data.facebook),
          showPhoneWeb: false,
          showViberTgWeb: false,
          showEmailFbWeb: false,
          showWardWeb: true,
          showPhonePrint: true,
          showWardPrint: true,
          profileStatus: "VERIFIED",
          verifiedById: admin.userId,
          verifiedAt: new Date(),
          consents: {
            create: [
              { consentType: "POLICY_AGREED", granted: true },
              { consentType: "WEB_DIRECTORY", granted: true },
              { consentType: "BOOK_PUBLICATION", granted: true },
              { consentType: "BOOK_PHONE", granted: true },
            ],
          },
        },
      });
    });
  } catch (err) {
    console.error("Admin add-member failed:", err);
    return NextResponse.json(
      { error: "သိမ်းဆည်းရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။" },
      { status: 500 }
    );
  }

  await logAudit({
    actorId: admin.userId,
    action: "ADMIN_ADD_MEMBER",
    targetType: "AlumniProfile",
    details: { alumniCode, fullName: data.fullName, tempPinExpiresAt: expiresAt.toISOString() },
  });

  return NextResponse.json({
    ok: true,
    alumniCode,
    fullName: data.fullName,
    tempPin,
    expiresAt: expiresAt.toISOString(),
  });
}
