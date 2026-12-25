import { requireVerifiedMember } from "@/lib/auth";
import { searchDirectory } from "@/lib/directory-query";
import { getActiveDormitoryNames } from "@/lib/dormitory-list";
import DirectoryClient from "@/components/DirectoryClient";

// This page reads the session cookie + DB on every request, so it
// cannot be prerendered at build time (same pattern as the admin
// print page). Without this the build fails with a prerender error.
export const instant = false;

// Server-rendered: verified members get the first results with the HTML
// (no loading spinner on arrival); searches still go through
// GET /api/directory. Unverified visitors see the same access message
// the client used to show after its 403 fetch.
export default async function DirectoryPage() {
  const session = await requireVerifiedMember();
  if (!session) {
    return (
      <DirectoryClient
        initialResults={[]}
        initialDormitoryOptions={[]}
        initialError="အတည်ပြုပြီးသော ဗဟန်း-ညောင်တုန်းနွယ်ဖွားသာ ဝင်ရောက်ကြည့်ရှုနိုင်ပါသည်။"
      />
    );
  }

  const [initial, initialDormitoryOptions] = await Promise.all([
    searchDirectory({}),
    getActiveDormitoryNames(),
  ]);

  return (
    <DirectoryClient
      initialResults={initial.results}
      initialTotal={initial.total}
      initialDormitoryOptions={initialDormitoryOptions}
    />
  );
}
