// Candidate duplicate pairs for the admin "စစ်ဆေးရန်" (review) tab:
// the same person may have filled the form twice (or a friend filled
// it again). Pure functions — the API route feeds plain rows in.
//
// A pair is a candidate when the name matches (honorific stripped) OR
// the phone numbers are near-identical (1-2 digits different, a likely
// typing mistake). Extra matching fields raise the score so the most
// suspicious pairs come first.

import { buildSearchNameKey, normalizeMyanmarText } from "./myanmar-utils";

export interface PairProfile {
  id: string;
  alumniCode: string;
  fullName: string;
  birthplace: string;
  dormitory: string;
  batchYearDisplay: string;
  currentMonastery: string | null;
  township: string | null;
  city: string;
  region: string | null;
  phone: string | null;
  profileStatus: string;
  adminNote: string | null;
  createdAt: string;
}

export interface DuplicatePair {
  a: PairProfile;
  b: PairProfile;
  score: number;
  reasons: string[];
  sameFields: string[];
  phoneDistance: number;
  autoReject: boolean;
  tier: "high" | "medium" | "low";
}

function norm(s: string | null | undefined): string {
  return normalizeMyanmarText(String(s || "")).replace(/\s+/g, "");
}

function phoneDigits(s: string | null): string {
  return String(s || "").replace(/\D/g, "");
}

/** Levenshtein distance, capped early above `cap`. */
export function editDistance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function pairKey(id1: string, id2: string): string {
  return id1 < id2 ? `${id1}|${id2}` : `${id2}|${id1}`;
}

export function buildDuplicatePairs(
  profiles: PairProfile[],
  reviewedDifferent: Set<string>
): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      const a = profiles[i];
      const b = profiles[j];
      if (reviewedDifferent.has(pairKey(a.id, b.id))) continue;

      const nameKey = (n: string) =>
        buildSearchNameKey(n.replace(/[\(（\[][^\)）\]]*[\)）\]]/g, " "));
      const nameSame =
        nameKey(a.fullName) !== "" &&
        nameKey(a.fullName) === nameKey(b.fullName);
      const pa = phoneDigits(a.phone);
      const pb = phoneDigits(b.phone);
      const phoneDist =
        pa.length >= 9 && pb.length >= 9 ? editDistance(pa, pb, 2) : 99;
      const phoneNear = phoneDist >= 1 && phoneDist <= 2;

      const reasons: string[] = [];
      const sameFields: string[] = [];
      let score = 0;
      if (nameSame) {
        reasons.push("အမည်တူ");
        sameFields.push("fullName");
        score += 3;
      }
      if (phoneNear) {
        reasons.push(`ဖုန်းနံပါတ် ${phoneDist} လုံးပဲ ကွာ`);
        score += 3;
      }
      const checks: Array<[string, string, string, number]> = [
        ["birthplace", "မွေးဇာတိတူ", norm(a.birthplace), 2],
        ["dormitory", "ကျောင်းဆောင်တူ", norm(a.dormitory), 1],
        ["batchYearDisplay", "ရောက်နှစ်တူ", norm(a.batchYearDisplay), 1],
        ["currentMonastery", "လက်ရှိကျောင်းတူ", norm(a.currentMonastery), 2],
        ["township", "မြို့နယ်တူ", norm(a.township || a.city), 1],
      ];
      const bVals: Record<string, string> = {
        birthplace: norm(b.birthplace),
        dormitory: norm(b.dormitory),
        batchYearDisplay: norm(b.batchYearDisplay),
        currentMonastery: norm(b.currentMonastery),
        township: norm(b.township || b.city),
      };
      // Placeholder values ("မသတ်မှတ်" = not specified) are not a
      // real match — both sides missing a value proves nothing.
      const placeholders = new Set(["မသတ်မှတ်", "-", "မရှိ", "အခြား"]);
      for (const [field, label, av, pts] of checks) {
        if (av && !placeholders.has(av) && av === bVals[field]) {
          reasons.push(label);
          sameFields.push(field);
          score += pts;
        }
      }
      // Candidate filter (2026-12-30, 587 pairs was far too many):
      // name alone or near-phone alone matches half the directory
      // (common names, phones sharing prefixes). A pair must agree
      // on more: name + 2 other fields, or near-phone + name, or
      // near-phone + 2 other fields.
      const otherMatches = sameFields.filter(
        (f) => f !== "fullName"
      ).length;
      const candidate =
        (nameSame && otherMatches >= 2) ||
        (phoneNear && nameSame) ||
        (phoneNear && otherMatches >= 2);
      if (!candidate) continue;

      // Admin rule 2026-12-30: name + phone 1-2 digits off +
      // dormitory + current monastery + township all matching is
      // the same person filled twice — the later entry is rejected
      // (record kept as REJECTED, not deleted).
      const strongMatch =
        nameSame &&
        phoneNear &&
        sameFields.includes("dormitory") &&
        sameFields.includes("currentMonastery") &&
        sameFields.includes("township");
      // The later entry is rejected — except one the admin already
      // VERIFIED, unless that later entry was friend-filled
      // (admin order 2026-12-30: friend-filled duplicates are
      // rejected even when verified, deleting them by hand is too
      // much work).
      const later = a.createdAt <= b.createdAt ? b : a;
      const laterFriendFilled = (later.adminNote || "").includes(
        "မိတ်ဆွေအတွက် ဖြည့်ပေးထားသည်"
      );
      const autoReject =
        strongMatch &&
        (later.profileStatus !== "VERIFIED" || laterFriendFilled);
      const tier: DuplicatePair["tier"] = strongMatch
        ? "high"
        : otherMatches >= 3
          ? "medium"
          : "low";
      pairs.push({
        a,
        b,
        score,
        reasons,
        sameFields,
        phoneDistance: phoneDist,
        autoReject,
        tier,
      });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  return pairs;
}
