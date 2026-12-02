import { prisma } from "@/lib/prisma";
import { decryptField } from "@/lib/crypto";
import type { SessionPayload } from "@/lib/crypto";

// One member's own profile as the profile page shows it. All values
// are JSON-plain (dates as ISO strings) so the object can travel from
// a server component to a client component.
export interface ProfileData {
  id: string;
  alumniCode: string;
  fullName: string;
  formerName?: string | null;
  birthplace: string;
  degreeName?: string | null;
  batchYearDisplay: string;
  dormitory: string;
  stayPeriod?: string | null;
  currentRoleOrMonastery: string;
  currentMonastery?: string | null;
  countryCode: string;
  countryName: string;
  isDomestic: boolean;
  region?: string | null;
  township?: string | null;
  city: string;
  wardOrVillage?: string | null;
  phonePrimary?: string | null;
  phoneSecondary?: string | null;
  viber?: string | null;
  telegram?: string | null;
  email?: string | null;
  facebook?: string | null;
  showPhoneWeb: boolean;
  showViberTgWeb: boolean;
  showEmailFbWeb: boolean;
  showWardWeb: boolean;
  showPhonePrint: boolean;
  showWardPrint: boolean;
  profileStatus: string;
  lastConfirmedAt?: string | null;
  consents: Array<{ consentType: string; granted: boolean }>;
  correctionRequests: Array<{ id: string; status: string; createdAt: string; reason?: string | null }>;
}

// The logged-in member's own profile, shared by GET /api/profile and
// by the server-rendered /profile page. Returns null when the session
// has no linked alumni profile (e.g. the admin account).
export async function getOwnProfile(session: SessionPayload): Promise<ProfileData | null> {
  if (!session.alumniId) return null;

  const profile = await prisma.alumniProfile.findUnique({
    where: { id: session.alumniId },
    include: {
      consents: true,
      correctionRequests: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!profile) return null;

  return {
    id: profile.id,
    alumniCode: profile.alumniCode,
    fullName: profile.fullName,
    formerName: profile.formerName,
    birthplace: profile.birthplace,
    degreeName: profile.degreeName,
    batchYearDisplay: profile.batchYearDisplay,
    dormitory: profile.dormitory,
    stayPeriod: profile.stayPeriod,
    currentRoleOrMonastery: profile.currentRoleOrMonastery,
    currentMonastery: profile.currentMonastery,
    countryCode: profile.countryCode,
    countryName: profile.countryName,
    isDomestic: profile.isDomestic,
    region: profile.region,
    township: profile.township,
    city: profile.city,
    wardOrVillage: profile.wardOrVillage,
    phonePrimary: decryptField(profile.phonePrimaryEnc),
    phoneSecondary: decryptField(profile.phoneSecondaryEnc),
    viber: decryptField(profile.viberEnc),
    telegram: decryptField(profile.telegramEnc),
    email: decryptField(profile.emailEnc),
    facebook: decryptField(profile.facebookEnc),
    showPhoneWeb: profile.showPhoneWeb,
    showViberTgWeb: profile.showViberTgWeb,
    showEmailFbWeb: profile.showEmailFbWeb,
    showWardWeb: profile.showWardWeb,
    showPhonePrint: profile.showPhonePrint,
    showWardPrint: profile.showWardPrint,
    profileStatus: profile.profileStatus,
    lastConfirmedAt: profile.lastConfirmedAt ? profile.lastConfirmedAt.toISOString() : null,
    consents: profile.consents.map((c) => ({ consentType: c.consentType, granted: c.granted })),
    correctionRequests: profile.correctionRequests.map((c) => ({
      id: c.id,
      status: c.status,
      createdAt: c.createdAt.toISOString(),
      reason: c.reason,
    })),
  };
}
