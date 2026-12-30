import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { encryptField, hmacLookup } from "@/lib/crypto";
import {
  buildSearchNameKey,
  isValidPhoneNumber,
  normalizeMyanmarText,
  normalizePhoneForHash,
  toWesternDigits,
} from "@/lib/myanmar-utils";
import { COUNTRIES, findCountryByTypedName } from "@/lib/mimu-locations";
import { generateNextAlumniCode } from "@/lib/alumni-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { autoRejectSweep } from "@/lib/auto-reject";

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    // 30 per 10 minutes per IP: one person may fill forms for many
    // friends in a row (2026-12-28 — the old 5 blocked that). Spam
    // still lands as PENDING and needs admin approval to log in.
    // Admin order 2026-12-28: IP limit OFF for 3 days (many friends
    // registering from shared IPs could not get in). The limit comes
    // back automatically after 2026-12-31 03:06 UTC (09:36 Rangoon).
    const limitOffUntil = Date.UTC(2026, 11, 31, 3, 6);
    const rl =
      Date.now() < limitOffUntil
        ? { allowed: true }
        : checkRateLimit(`register:${ip}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "စာရင်းသွင်းမှု များနေပါသည်။ ခေတ္တစောင့်ပြီးမှ ပြန်ကြိုးစားပါ။" },
        { status: 429 }
      );
    }

    const body = await req.json();

    // No consent checkboxes on the form anymore (admin decision
    // 2026-11-25): submitting the form itself implies agreement to the
    // members-only web directory and to the print book.

    const fullName = normalizeMyanmarText(String(body.fullName || ""));
    const birthplace = normalizeMyanmarText(String(body.birthplace || ""));
    const degreeName = normalizeMyanmarText(String(body.degreeName || ""));
    const batchYearDisplayRaw = normalizeMyanmarText(String(body.batchYearDisplay || ""));
    const batchYearDisplay = batchYearDisplayRaw || "မသတ်မှတ်";
    const dormitoryRaw = normalizeMyanmarText(String(body.dormitory || ""));
    const dormitory = dormitoryRaw && dormitoryRaw !== "အခြား" ? dormitoryRaw : "";
    const currentMonastery = normalizeMyanmarText(String(body.currentMonastery || ""));
    const currentRoleOrMonastery =
      normalizeMyanmarText(String(body.currentRoleOrMonastery || "")) || "";
    const phonePrimary = toWesternDigits(String(body.phonePrimary || "")).trim();
    const city = normalizeMyanmarText(String(body.city || ""));
    // "မိတ်ဆွေအတွက် ဖြည့်ပေးရန်" (fill for a friend, 2026-12-27): no
    // password is chosen by the filler — the PIN is auto-set to the
    // phone's last 3 digits twice, like admin single-add. The profile
    // stays PENDING; login opens only after admin approval.
    const forFriend = body.forFriend === true;
    const password = forFriend
      ? (() => {
          const last3 = normalizePhoneForHash(
            toWesternDigits(String(body.phonePrimary || "")).trim()
          ).slice(-3);
          return last3 + last3;
        })()
      : String(body.password || "");

    // Resolve the country FIRST: a known country typed into the "အခြား"
    // box (e.g. မြန်မာ / Myanmar) is stored under its real code, never as
    // a stray "other" record — otherwise the directory's Myanmar filter
    // cannot find that member (ND-0007). Everything below (domestic vs
    // foreign shape) follows the resolved code.
    let countryCode = String(body.countryCode || "MM").trim();
    let countryName: string;
    if (countryCode === "OTHER") {
      const typed = normalizeMyanmarText(String(body.countryOther || "အခြား"));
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
    // Domestic users pick a township (မြို့နယ်) and no longer enter a
    // separate city (မြို့) — the township is stored as the city.
    // Foreign users have no township: the form's domestic township
    // dropdown is hidden for them, so any township value in the request
    // is a stale default (e.g. ကမာရွတ်) and must not be stored. A member
    // resolved to MM from the OTHER box has no township either — their
    // typed city is kept as the city instead.
    // A literal "အခြား" is never a real township: the form resolves it
    // to the typed name before sending. Anything still arriving as
    // "အခြား" is a stale client, so treat it as missing (the required
    // check below then rejects it) instead of storing the word itself.
    const townshipRaw =
      isDomestic && body.township ? normalizeMyanmarText(String(body.township)) : "";
    const township = townshipRaw && townshipRaw !== "အခြား" ? townshipRaw : null;

    if (
      !fullName ||
      !birthplace ||
      !dormitory ||
      !currentMonastery ||
      !phonePrimary ||
      !((isDomestic && (township || city)) || (!isDomestic && city)) ||
      password.length < 6
    ) {
      return NextResponse.json(
        { error: "မဖြစ်မနေ ဖြည့်သွင်းရမည့် အချက်အလက်များနှင့် စကားဝှက် (အနည်းဆုံး ၆ လုံး) ကို ပြည့်စုံစွာ ဖြည့်ပါ။" },
        { status: 400 }
      );
    }

    // Phone boxes hold numbers only: reject text here (the form filters
    // it live too). Without this, the hash function would silently strip
    // the letters and could even store an empty number.
    if (!isValidPhoneNumber(phonePrimary)) {
      return NextResponse.json(
        { error: "ဖုန်းနံပါတ် (အဓိက) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။ ဥပမာ - 09..." },
        { status: 400 }
      );
    }
    const phoneSecondaryRaw = toWesternDigits(String(body.phoneSecondary || "")).trim();
    if (phoneSecondaryRaw && !isValidPhoneNumber(phoneSecondaryRaw)) {
      return NextResponse.json(
        { error: "ဖုန်း (အရန်) မှာ ဂဏန်းများသာ ထည့်သွင်းပါ။" },
        { status: 400 }
      );
    }

    const region = body.region ? normalizeMyanmarText(String(body.region)) : null;
    const wardOrVillage = body.wardOrVillage
      ? normalizeMyanmarText(String(body.wardOrVillage))
      : null;

    if (isDomestic && township && !region) {
      return NextResponse.json(
        { error: "ပြည်တွင်းနေထိုင်သူအတွက် တိုင်းဒေသကြီး / ပြည်နယ်ကို ရွေးချယ်ပါ။" },
        { status: 400 }
      );
    }

    const phoneNorm = normalizePhoneForHash(phonePrimary);
    const phoneLookupHash = hmacLookup(phoneNorm);

    // Block duplicate phone: a login account OR any existing profile
    // (e.g. CSV-imported, no login yet) with this number means the
    // form was already filled — tell them so (admin order 2026-12-28).
    const [existingUser, existingProfile] = await Promise.all([
      prisma.user.findUnique({
        where: { loginPhoneHash: phoneLookupHash },
        select: { id: true },
      }),
      prisma.alumniProfile.findFirst({
        where: {
          phoneLookupHash,
          profileStatus: { notIn: ["MERGED", "REJECTED"] },
        },
        select: { id: true },
      }),
    ]);
    if (existingUser || existingProfile) {
      return NextResponse.json(
        {
          error:
            "ဤဖုန်းနံပါတ်ဖြင့် ဖြည့်သွင်းပြီးသား ဖြစ်ပါသည်။ ထပ်ဖြည့်စရာ မလိုပါ။",
        },
        { status: 409 }
      );
    }

    const emailRaw = toWesternDigits(String(body.email || "")).trim().toLowerCase();
    if (emailRaw) {
      const existingEmail = await prisma.user.findUnique({
        where: { loginEmail: emailRaw },
      });
      if (existingEmail) {
        return NextResponse.json(
          { error: "ဤအီးမေးလ်ဖြင့် စာရင်းသွင်းပြီးသား ဖြစ်နေပါသည်။ Login ဝင်၍ စစ်ဆေးပါ။" },
          { status: 409 }
        );
      }
    }

    const batchDigits = toWesternDigits(batchYearDisplay).match(/\d{4}/);
    const batchYearMm = batchDigits ? parseInt(batchDigits[0], 10) : null;

    const passwordHash = await hashPassword(password);

    const monkOrLay = ["MONK", "LAY", "NUN", "OTHER"].includes(body.monkOrLay)
      ? body.monkOrLay
      : "MONK";

    let result: { user: { id: string }; profile: { id: string; alumniCode: string } } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const alumniCode = await generateNextAlumniCode();
      try {
        result = await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              loginPhoneHash: phoneLookupHash,
              loginEmail: emailRaw || null,
              passwordHash,
              role: "MEMBER",
              accountStatus: "ACTIVE",
            },
          });

          const profile = await tx.alumniProfile.create({
            data: {
              userId: user.id,
              alumniCode,
              monkOrLay,
              fullName,
              normalizedName: buildSearchNameKey(fullName),
              formerName: body.formerName ? normalizeMyanmarText(String(body.formerName)) : null,
              birthplace,
              degreeName: degreeName || null,
              batchYearMm,
              batchYearDisplay,
              batchYearApprox: Boolean(body.batchYearApprox),
              dormitory,
              stayPeriod: body.stayPeriod ? normalizeMyanmarText(String(body.stayPeriod)) : null,
              currentRoleOrMonastery,
              currentMonastery: currentMonastery || null,
              messageToAlumni: body.messageToAlumni
                ? normalizeMyanmarText(String(body.messageToAlumni))
                : null,
              countryCode,
              countryName,
              isDomestic,
              region,
              township,
              city: isDomestic ? township || city : city,
              wardOrVillage,
              phonePrimaryEnc: encryptField(phonePrimary)!,
              phoneLookupHash,
              phoneSecondaryEnc: encryptField(toWesternDigits(String(body.phoneSecondary || "")).trim()),
              viberEnc: encryptField(toWesternDigits(String(body.viber || "")).trim()),
              telegramEnc: encryptField(toWesternDigits(String(body.telegram || "")).trim()),
              emailEnc: encryptField(emailRaw),
              facebookEnc: encryptField(toWesternDigits(String(body.facebook || "")).trim()),
              // Part (င) visibility choices were removed from the form
              // (admin decision 2026-11-25). Defaults are the old form
              // defaults: phone / Viber / Email hidden on the web, ward
              // shown on web and in print. The member can change all of
              // these later on their Profile page.
              showPhoneWeb: false,
              showViberTgWeb: false,
              showEmailFbWeb: false,
              showWardWeb: true,
              showPhonePrint: true, // phone is always in the print book (admin decision 2026-11-25); a member can turn it off on their Profile page
              showWardPrint: true,
              // Friend-filled rows carry a marker so the admin knows
              // the PIN is the auto last-3-digits-twice one.
              adminNote: (() => {
                const note = body.adminNote
                  ? normalizeMyanmarText(String(body.adminNote))
                  : "";
                const marked = forFriend
                  ? `[မိတ်ဆွေအတွက် ဖြည့်ပေးထားသည်]${note ? " " + note : ""}`
                  : note;
                return marked || null;
              })(),
              referrerName: body.referrerName ? normalizeMyanmarText(String(body.referrerName)) : null,
              bestContactTime: body.bestContactTime
                ? normalizeMyanmarText(String(body.bestContactTime))
                : null,
              printExclusionNote: body.printExclusionNote
                ? normalizeMyanmarText(String(body.printExclusionNote))
                : null,
              profileStatus: "PENDING",
              consents: {
                // Registration implies agreement: web directory + print
                // book are granted (so no alumnus is left out of the book),
                // and phone is included in the print book too (admin
                // decision 2026-11-25). The member can change both later
                // on their Profile page.
                create: [
                  { consentType: "POLICY_AGREED", granted: true },
                  { consentType: "WEB_DIRECTORY", granted: true },
                  { consentType: "BOOK_PUBLICATION", granted: true },
                  { consentType: "BOOK_PHONE", granted: true },
                ],
              },
            },
          });
          return { user, profile };
        });
        break;
      } catch (txErr: unknown) {
        const errObj = txErr as { code?: string; meta?: { target?: string[] } };
        if (errObj?.code === "P2002") {
          const target = errObj.meta?.target || [];
          if (target.includes("loginPhoneHash") || target.includes("loginEmail")) {
            return NextResponse.json(
              { error: "ဤဖုန်းနံပါတ်ဖြင့် ဖြည့်သွင်းပြီးသား ဖြစ်ပါသည်။ ထပ်ဖြည့်စရာ မလိုပါ။" },
              { status: 409 }
            );
          }
          if (target.includes("alumniCode") && attempt < 2) {
            continue;
          }
        }
        throw txErr;
      }
    }

    if (!result) {
      throw new Error("Could not generate unique alumniCode");
    }

    // No session: PENDING members cannot log in until the admin
    // approves (user decision 2026-12-27, applies to self-filled and
    // friend-filled registrations alike).
    // Same-person-twice rule (admin, 2026-12-30): if this entry
    // matches an earlier one on name + near phone + dormitory +
    // monastery + township, it goes straight to REJECTED.
    try {
      await autoRejectSweep(result.user.id);
    } catch {
      // Registration itself already succeeded; the review tab sweep
      // will catch it later.
    }

    await logAudit({
      actorId: result.user.id,
      action: "ALUMNI_REGISTERED",
      targetType: "AlumniProfile",
      targetId: result.profile.id,
      details: { alumniCode: result.profile.alumniCode, forFriend },
    });

    return NextResponse.json({
      ok: true,
      alumniCode: result.profile.alumniCode,
    });
  } catch (err) {
    console.error("Registration error:", err);
    return NextResponse.json(
      { error: "စာရင်းသွင်းရာတွင် အမှားအယွင်း ဖြစ်ပွားပါသည်။" },
      { status: 500 }
    );
  }
}
