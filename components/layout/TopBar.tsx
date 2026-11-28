"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search, Bell, User, LogOut, Settings, Menu } from "lucide-react";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { MainNav } from "@/components/layout/MainNav";
import type { NavGroup } from "@/components/layout/navLinks";
import { Logo } from "@/components/vibe/Logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SearchBar } from "@/components/search/SearchBar";
import { useClerk } from "@clerk/nextjs";

interface TopBarProps {
  user: {
    email?: string;
  };
  profile?: {
    username: string;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
  /**
   * Unread notifications behind the bell. Defaults to 0 so the badge stays
   * hidden for any caller that does not supply it -- the safe direction, since
   * the bug being fixed here was a badge that claimed unread items it did not
   * have.
   */
  notificationCount?: number;
  /** The groups the viewer is in, for the Groups menu of the page links. */
  groups: NavGroup[];
  /** Who is signed in, so that menu can leave them out of their own groups' people. */
  viewerId: string;
}

export function TopBar({ user, profile, notificationCount = 0, groups, viewerId }: TopBarProps) {
  const router = useRouter();
  const { signOut } = useClerk();
  const [showSearch, setShowSearch] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowProfileMenu(false);
      }
    }

    if (showProfileMenu) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showProfileMenu]);

  const handleSignOut = async () => {
    await signOut({ redirectUrl: "/" });
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-light-border bg-light-background/95 backdrop-blur supports-[backdrop-filter]:bg-light-background/60">
      <div className="container flex h-16 items-center justify-between px-4 mx-auto max-w-screen-2xl">
        {/* Left: Hamburger + Logo + page links */}
        <div className="flex items-center gap-2 lg:gap-6">
          {/* Menu button, wherever the page links below do not show: phones as
              before, and now also the widths between a phone and `lg`, which
              used to have no way to another page but the dashboard. It opens
              the same drawer either way. */}
          <button
            onClick={() => setShowMobileNav(true)}
            className="lg:hidden p-2 rounded-lg hover:bg-light-background-hover transition-colors"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5 text-light-text-secondary" />
          </button>

          <button
            onClick={() => router.push("/dashboard")}
            className="flex items-center transition-opacity hover:opacity-80"
          >
            <Logo width={150} height={60} className="h-10 w-auto" />
          </button>

          {/* Page links, from `lg` up: five entries and a usable search box do
              not fit beside each other in less. */}
          <MainNav groups={groups} viewerId={viewerId} className="hidden lg:flex" />
        </div>

        {/* Center: Search. The margin narrows at `lg`, where the page links
            first take their room, and widens again once there is room. */}
        <div className="flex-1 min-w-0 max-w-md mx-8 lg:mx-4 xl:mx-8 hidden md:block">
          <SearchBar placeholder="Search wishlists, groups, gifts, people..." />
        </div>

        {/* Right: Actions & Profile */}
        <div className="flex items-center gap-3">
          {/* Mobile search toggle */}
          <button
            onClick={() => setShowSearch(!showSearch)}
            className="md:hidden p-2 rounded-lg hover:bg-light-background-hover transition-colors"
          >
            <Search className="w-5 h-5 text-light-text-secondary" />
          </button>

          {/* Notifications */}
          <button
            onClick={() => router.push("/notifications")}
            className="relative p-2 rounded-lg hover:bg-light-background-hover transition-colors"
            aria-label={
              notificationCount > 0
                ? `Notifications, ${notificationCount} unread`
                : "Notifications"
            }
          >
            <Bell className="w-5 h-5 text-light-text-secondary" />
            {/* Notification badge. Cranberry, not evergreen: this is an alert,
                and evergreen is the brand surface colour here.

                Now gated on a real count. It used to render unconditionally,
                so the bell claimed something to see whether or not anything
                was there -- and clicking it 404'd, because /notifications did
                not exist yet. The count comes from the same reminders the
                dashboard layout already fetches for DateReminderBanner,
                filtered by lib/notifications/unread.ts so the badge and the
                page cannot disagree about what "unread" means. */}
            {notificationCount > 0 && (
              <span
                className="absolute top-1 right-1 w-2 h-2 bg-accent rounded-full"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Profile Avatar with Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 p-1 rounded-lg hover:bg-light-background-hover transition-colors"
            >
              <Avatar className="h-8 w-8">
                {profile?.avatar_url && <AvatarImage src={profile.avatar_url} />}
                <AvatarFallback>
                  {profile?.display_name?.charAt(0).toUpperCase() ||
                   profile?.username?.charAt(0).toUpperCase() ||
                   user.email?.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </button>

            {/* Dropdown Menu */}
            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-light-border bg-light-background shadow-lg overflow-hidden">
                {/* User Info */}
                <div className="px-4 py-3 border-b border-light-border">
                  <p className="text-sm font-medium text-light-text-primary truncate">
                    {profile?.display_name || profile?.username || "User"}
                  </p>
                  <p className="text-xs text-light-text-secondary truncate">
                    {user.email}
                  </p>
                </div>

                {/* Menu Items */}
                <div className="py-1">
                  <button
                    onClick={() => {
                      router.push("/profile");
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-light-text-primary hover:bg-light-background transition-colors"
                  >
                    <User className="w-4 h-4" />
                    Profile
                  </button>
                  <button
                    onClick={() => {
                      router.push("/settings");
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-light-text-primary hover:bg-light-background transition-colors"
                  >
                    <Settings className="w-4 h-4" />
                    Settings
                  </button>
                </div>

                {/* Logout */}
                <div className="border-t border-light-border">
                  <button
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-error hover:bg-error-light transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile search bar */}
      {showSearch && (
        <div className="md:hidden px-4 pb-4">
          <SearchBar placeholder="Search wishlists, groups, gifts, people..." />
        </div>
      )}

    </header>

      {/* Mobile navigation drawer.

          Deliberately a SIBLING of <header>, not a child. The header carries
          `backdrop-blur`, and an element with a backdrop-filter becomes the
          containing block for its `position: fixed` descendants -- so nested
          inside it, the drawer's full-screen backdrop and full-height panel
          were being laid out against a ~64px header box instead of the
          viewport. The panel collapsed to the header's height, which read as
          a menu with no background at all. */}
      <MobileDrawer
        isOpen={showMobileNav}
        onClose={() => setShowMobileNav(false)}
        user={user}
        profile={profile}
      />
    </>
  );
}
