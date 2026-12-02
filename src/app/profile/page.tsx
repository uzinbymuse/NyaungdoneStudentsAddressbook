import { requireAuthenticated } from "@/lib/auth";
import { getOwnProfile } from "@/lib/profile-data";
import ProfileClient from "@/components/ProfileClient";

// This page reads the session cookie + DB on every request, so it
// cannot be prerendered at build time (same pattern as the admin
// print page). Without this the build fails with a prerender error.
export const instant = false;

// Server-rendered: the member's own profile arrives with the HTML (no
// loading spinner on arrival). Refreshes after a save still go through
// GET /api/profile. A session with no linked alumni profile (e.g. the
// admin account) sees the same "login to view" message as before.
export default async function ProfilePage() {
  const session = await requireAuthenticated();
  const profile = session ? await getOwnProfile(session) : null;
  return <ProfileClient initialProfile={profile} />;
}
