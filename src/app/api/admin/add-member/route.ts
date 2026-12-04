// Admin adds ONE member directly (for alumni who cannot fill the form
// themselves). The member is created VERIFIED at once (no separate
// approval), with a login PIN derived from the phone number — its last 3
// digits, twice (e.g. phone ...456 -> PIN 456456).
//
// Validation mirrors the REGISTER form / API, not the Excel import:
// the must-fill fields are exactly the register form's must-fill
// section — fullName, birthplace, country, region/township, dormitory,
// currentMonastery, phonePrimary. monkOrLay defaults to MONK,
// batchYearDisplay and currentRoleOrMonastery may be empty (the member
// or admin can fill them later via the optional section / edit).
// The PIN has NO expiry and NO forced change (user's explicit decision):
// the account is a normal account (passwordIsTemporary=false), so the
// member can keep this PIN indefinitely and change it voluntarily on
// the Profile page. Trade-off, stated plainly: the PIN is guessable
// from the phone number (visible to all logged-in members in the
// directory) and stays guessable until the member changes it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, hashPassword } from "@/lib/auth";
import { encryptField, hmacLookup } from "@/lib/crypto";
import { COUNTRIES, findCountryByTypedName } from "@/lib/mimu-locations";
import {
  buildSearchNameKey,
  isValidPhoneNumber,
  normalizeMyanmarText,
  normalizePhoneForHash,
  toWesternDigits,
} from "@/lib/myanmar-utils";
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

  const str = (k: string) => String(body[k] || "");
  const fullName = normalizeMyanmarText(str("fullName"));
  const birthplace = normalizeMyanmarText(str("birthplace"));
  const dormitory = normalizeMyanmarText(str("dormitory"));
  const currentMonastery = normalizeMyanmarText(str("currentMonastery"));
  const currentRoleOrMonastery = normalizeMyanmarText(str("currentRoleOrMonastery")) || "";
  const degreeName = normalizeMyanmarText(str("degreeName")) || null;
  const batchYearDisplay = normalizeMyanmarText(str("batchYearDisplay")) || "";
  const phonePrimary = toWesternDigits(str("phonePrimary")).trim();
  const townshipOrCity = normalizeMyanmarText(str("townshipOrCity"));

  // Resolve the country FIRST (same block as the register API): a known
  // country typed into the "အခြား" box is stored under its real code.
  let countryCode = str("countryCode").trim() || "MM";
  let countryName: string;
  if (countryCode === "OTHER") {
    const typed = normalizeMyanmarText(str("countryOther") || "အခြား");
    const matched = findCountryByTypedName(typed);
    if (matched && matched.code !== "OTHER") {
      countryCode = matched.code;
      countryName = matched.nameMm;
    } else {
      countryName = typed;
    }
  } else {
    const countryObj = COUNTRIES.find((c) => c.code === countryCode);
    countryName = countryObj?.nameMm || "မြန်မာ";
  }
  const isDomestic = countryCode === "MM";
  // Domestic users pick a township (stored as the city too). Foreign
  // users have no township; an OTHER->MM member keeps the typed city.
  // A literal "အခြား" is never a real township/city: the form resolves
  // it to the typed name before sending. Treat a stray "အခြား" as
  // missing so the must-fill check below rejects it instead of storing
  // the word itself.
  const township =
    isDomestic && str("countryCode").trim() === "MM" && townshipOrCity && townshipOrCity !== "အခြား"
      ? townshipOrCity
      : null;
  const city = townshipOrCity === "အခြား" ? "" : townshipOrCity;

  // Must-fill check — the register form's must-fill section (minus the
  // password, which the auto PIN replaces).
  if (
    !fullName ||
    !birthplace ||
    !dormitory ||
    !currentMonastery ||
    !phonePrimary ||
    !((isDomestic && (township || city)) || (!isDomestic && city))
  ) {
    return NextResponse.json(
      { error: "မဖြစ်မနေ ဖြည့်သွင်းရမည့် အချက်အလက်များကို ပြည့်စုံစွာ ဖြည့်ပါ။" },
      { status: 400 }
    );
  }
  const region = normalizeMyanmarText(str("region")) || null;
  if (isDomestic && township && !region) {
    return NextResponse.json(
      { error: "ပြည်တွင်းနေထိုင်သူအတွက် တိုင်းဒေသကြီး / ပြည်နယ်ကို ရွေးချယ်ပါ။" },
      { status: 400 }
    );
  }

  if (!isValidPhoneNumber(phonePrimary)) {
    return NextResponse.json(
      { error: "ဖုန်းနံပါတ် (အဓိက) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။ ဥပမာ - 09..." },
      { status: 400 }
    );
  }
  const phoneSecondaryRaw = toWesternDigits(str("phoneSecondary")).trim();
  if (phoneSecondaryRaw && !isValidPhoneNumber(phoneSecondaryRaw)) {
    return NextResponse.json(
      { error: "ဖုန်း (အရန်) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။" },
      { status: 400 }
    );
  }
  const emailRaw = toWesternDigits(str("email")).trim().toLowerCase();
  if (emailRaw && !/.+@.+\..+/.test(emailRaw)) {
    return NextResponse.json({ error: "အီးမေးလ် ပုံစံ မမှန်ပါ။" }, { status: 400 });
  }

  // Duplicate check: phone hash in both tables, email in User.
  const phoneLookupHash = hmacLookup(normalizePhoneForHash(phonePrimary));
  const [phoneUsers, phoneProfiles] = await Promise.all([
    prisma.user.findMany({
      where: { loginPhoneHash: phoneLookupHash },
      select: { profile: { select: { alumniCode: true } } },
    }),
    prisma.alumniProfile.findMany({
      where: { phoneLookupHash },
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
  if (emailRaw) {
    const emailUser = await prisma.user.findFirst({
      where: { loginEmail: emailRaw },
      select: { id: true },
    });
    if (emailUser) {
      return NextResponse.json(
        { error: "ဤအီးမေးလ်ဖြင့် စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည်။" },
        { status: 409 }
      );
    }
  }

  // PIN: last 3 digits of the phone number, twice. No expiry, no
  // forced change — a normal account (see the file header).
  const digits = normalizePhoneForHash(phonePrimary);
  const last3 = digits.slice(-3);
  const tempPin = last3 + last3;

  const tempPinHash = await hashPassword(tempPin);
  const lastProfile = await prisma.alumniProfile.findFirst({
    orderBy: { alumniCode: "desc" },
    select: { alumniCode: true },
  });
  const alumniCode = nextAlumniCode(lastProfile?.alumniCode || null);

  const monkOrLay = ["MONK", "LAY", "NUN", "OTHER"].includes(str("monkOrLay"))
    ? (str("monkOrLay") as "MONK" | "LAY" | "NUN" | "OTHER")
    : "MONK";
  const batchDigits = toWesternDigits(batchYearDisplay).match(/\d{4}/);
  const batchYearMm = batchDigits ? parseInt(batchDigits[0], 10) : null;

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          loginPhoneHash: phoneLookupHash,
          loginEmail: emailRaw || null,
          passwordHash: tempPinHash,
          passwordIsTemporary: false,
          role: "MEMBER",
          accountStatus: "ACTIVE",
        },
      });
      await tx.alumniProfile.create({
        data: {
          userId: user.id,
          alumniCode,
          monkOrLay,
          fullName,
          normalizedName: buildSearchNameKey(fullName),
          birthplace,
          degreeName,
          batchYearMm,
          batchYearDisplay,
          dormitory,
          currentMonastery: currentMonastery || null,
          currentRoleOrMonastery,
          countryCode,
          countryName,
          isDomestic,
          region,
          township,
          city,
          wardOrVillage: normalizeMyanmarText(str("wardOrVillage")) || null,
          phonePrimaryEnc: encryptField(phonePrimary)!,
          phoneLookupHash,
          phoneSecondaryEnc: encryptField(phoneSecondaryRaw || null),
          viberEnc: encryptField(toWesternDigits(str("viber")).trim() || null),
          telegramEnc: encryptField(toWesternDigits(str("telegram")).trim() || null),
          emailEnc: encryptField(emailRaw || null),
          facebookEnc: encryptField(toWesternDigits(str("facebook")).trim() || null),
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
    details: { alumniCode, fullName },
  });

  return NextResponse.json({
    ok: true,
    alumniCode,
    fullName,
    tempPin,
  });
}
