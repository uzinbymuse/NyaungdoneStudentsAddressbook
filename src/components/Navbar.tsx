"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  FileText,
  Home,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";

interface MeUser {
  id: string;
  role: "MEMBER" | "ADMIN";
  profileStatus: string;
  profile?: {
    fullName: string;
    alumniCode: string;
  } | null;
}

export function Navbar() {
  const [user, setUser] = useState<MeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (active) {
          setUser(d.user ?? null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  // Close the mobile drawer on navigation, Escape, and lock body scroll
  // while it is open.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMenuOpen(false);
    router.push("/");
    router.refresh();
  }

  const canSeeDirectory = !!user && (user.profileStatus === "VERIFIED" || user.role === "ADMIN");
  const drawerLink =
    "flex items-center gap-3 rounded-xl px-3 py-3 text-base font-medium text-stone-800 hover:bg-amber-50";
  const drawerLinkActive = (href: string) =>
    pathname === href ? " bg-amber-50 font-bold text-amber-900" : "";

  return (
    <>
    <header className="no-print sticky top-0 z-40 border-b border-amber-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5 text-amber-900">
          <img
            src="/logo.png"
            alt="ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက် လိုဂို"
            className="h-9 w-9 shrink-0 object-contain sm:h-11 sm:w-11"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold leading-normal text-stone-900 sm:text-base sm:leading-[1.7]">
              ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက်
            </div>
            {/* Subtitle hidden on phones: the header must stay one short
                row so the content below is visible. */}
            <div className="mt-2 hidden text-xs leading-relaxed text-amber-800 sm:block">
              ဗဟန်း-ညောင်တုန်းနွယ်ဖွား လိပ်စာမှတ်တမ်း
            </div>
          </div>
        </Link>

        {/* Desktop nav — unchanged. */}
        <nav className="hidden flex-wrap items-center gap-2 text-sm font-medium md:flex">
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-stone-700 hover:bg-stone-100"
          >
            <FileText className="h-4 w-4" />
            <span>မူဝါဒ</span>
          </Link>

          {!loading && !user && (
            <>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-4 py-2 text-white hover:bg-amber-900"
              >
                <span>စာရင်းသွင်းရန်</span>
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-stone-800 hover:bg-stone-50"
              >
                <LogIn className="h-4 w-4" />
                <span>Login ဝင်ရန်</span>
              </Link>
            </>
          )}

          {!loading && user && (
            <>
              {canSeeDirectory && (
                <Link
                  href="/directory"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-amber-900 hover:bg-amber-100"
                >
                  <Users className="h-4 w-4" />
                  <span>ဗဟန်း-ညောင်တုန်းနွယ်ဖွား</span>
                </Link>
              )}

              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-stone-700 hover:bg-stone-100"
              >
                <User className="h-4 w-4" />
                <span>ကျွန်ုပ်၏ Profile</span>
              </Link>

              {user.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-white hover:bg-stone-800"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Admin Panel</span>
                </Link>
              )}

              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-stone-700 hover:bg-stone-100"
              >
                <LogOut className="h-4 w-4" />
                <span>ထွက်ရန်</span>
              </button>
            </>
          )}
        </nav>

        {/* Mobile: hamburger button only — the nav lives in the drawer. */}
        <button
          type="button"
          aria-label={menuOpen ? "မီနူးပိတ်မည်" : "မီနူးဖွင့်မည်"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          className="inline-flex shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white p-2.5 text-stone-800 hover:bg-stone-100 md:hidden"
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>
    </header>

    {/* Mobile drawer (right slide-in) + backdrop.
        MUST live outside <header>: the header's backdrop-blur makes it a
        containing block for fixed descendants, so a drawer rendered
        inside it is squeezed into the header's own box and the links are
        cut off (seen on the phone 2026-11-29 — only the header row
        showed). As a sibling of the header, fixed = viewport. */}
    {menuOpen && (
      <div className="fixed inset-0 z-50 md:hidden">
        <button
          type="button"
          aria-label="မီနူးပိတ်မည်"
          onClick={() => setMenuOpen(false)}
          className="absolute inset-0 bg-black/50"
        />
        <div className="absolute inset-y-0 right-0 flex w-4/5 max-w-xs flex-col bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <img src="/logo.png" alt="" className="h-9 w-9 shrink-0 object-contain" />
              <span className="truncate text-sm font-bold text-stone-900">
                ပါဠိတက္ကသိုလ် ညောင်တုန်းကျောင်းတိုက်
              </span>
            </div>
            <button
              type="button"
              aria-label="မီနူးပိတ်မည်"
              onClick={() => setMenuOpen(false)}
              className="shrink-0 rounded-lg p-2 text-stone-700 hover:bg-stone-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            <Link href="/" className={drawerLink + drawerLinkActive("/")}>
              <Home className="h-5 w-5 text-amber-800" />
              <span>မူလစာမျက်နှာ</span>
            </Link>
            {canSeeDirectory && (
              <Link href="/directory" className={drawerLink + drawerLinkActive("/directory")}>
                <Users className="h-5 w-5 text-amber-800" />
                <span>ဗဟန်း-ညောင်တုန်းနွယ်ဖွား</span>
              </Link>
            )}
            <Link href="/privacy" className={drawerLink + drawerLinkActive("/privacy")}>
              <FileText className="h-5 w-5 text-amber-800" />
              <span>မူဝါဒ</span>
            </Link>
            {!loading && !user && (
              <>
                <Link href="/register" className={drawerLink + drawerLinkActive("/register")}>
                  <User className="h-5 w-5 text-amber-800" />
                  <span>စာရင်းသွင်းရန်</span>
                </Link>
                <Link href="/login" className={drawerLink + drawerLinkActive("/login")}>
                  <LogIn className="h-5 w-5 text-amber-800" />
                  <span>Login ဝင်ရန်</span>
                </Link>
              </>
            )}
            {!loading && user && (
              <>
                <Link href="/profile" className={drawerLink + drawerLinkActive("/profile")}>
                  <User className="h-5 w-5 text-amber-800" />
                  <span>ကျွန်ုပ်၏ Profile</span>
                </Link>
                {user.role === "ADMIN" && (
                  <Link href="/admin" className={drawerLink + drawerLinkActive("/admin")}>
                    <ShieldCheck className="h-5 w-5 text-amber-800" />
                    <span>Admin Panel</span>
                  </Link>
                )}
              </>
            )}
          </nav>

          {!loading && user && (
            <div className="border-t border-stone-200 p-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-base font-medium text-stone-800 hover:bg-stone-100"
              >
                <LogOut className="h-5 w-5 text-amber-800" />
                <span>ထွက်ရန်</span>
              </button>
            </div>
          )}
        </div>
      </div>
    )}
    </>
  );
}
