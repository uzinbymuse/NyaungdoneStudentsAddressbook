import { requireVerifiedMember } from "@/lib/auth";
import { searchDirectory } from "@/lib/directory-query";
import { getActiveDormitoryNames } from "@/lib/dormitory-list";
import DirectoryClient from "@/components/DirectoryClient";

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

  const [initialResults, initialDormitoryOptions] = await Promise.all([
    searchDirectory({}),
    getActiveDormitoryNames(),
  ]);

  return (
    <DirectoryClient
      initialResults={initialResults}
      initialDormitoryOptions={initialDormitoryOptions}
    />
  );
}
