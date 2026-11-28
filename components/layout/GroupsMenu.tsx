"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Briefcase, ChevronDown, ChevronRight, Grid, Home, Plus, User, Users } from "lucide-react";
import { getGroupById } from "@/lib/actions/groups";
import { personName } from "@/lib/occasions/audience";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { navItemClass, type NavGroup } from "./navLinks";

// The same icon per kind of group as the Groups page and a group's own page.
const groupTypeIcons = {
  family: Home,
  friends: Users,
  work: Briefcase,
  custom: Grid,
};

const rowClass =
  "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm font-medium text-light-text-primary transition-colors hover:bg-light-background-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

const quietLinkClass =
  "inline-flex items-center gap-1 rounded-sm px-2 py-1.5 text-xs font-medium text-light-text-secondary transition-colors hover:bg-light-background-hover hover:text-light-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

interface GroupsMenuProps {
  /** The groups the viewer is in, from the layout. The menu lists these and nothing it finds itself. */
  groups: NavGroup[];
  viewerId: string;
  /** Whether the page that is open is a groups page. */
  current: boolean;
}

/**
 * The Groups entry of the top bar: the viewer's groups, and under an opened
 * group its people, each leading to their wishlist with their profile beside
 * it.
 *
 * A group's people are read only when that group is opened, through
 * getGroupById() -- the action the group's own page reads them with, which
 * answers only for a member of the group. So the menu can show nobody the
 * group page would not, and a page that never opens the menu asks nothing.
 */
export function GroupsMenu({ groups, viewerId, current }: GroupsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Someone in one group has nothing to choose between, so its people show at once.
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(
    () => new Set(groups.length === 1 ? [groups[0].id] : []),
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return;

    function handleMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const toggleGroup = (groupId: string) =>
    setOpenGroups((open) => {
      const next = new Set(open);
      if (!next.delete(groupId)) next.add(groupId);
      return next;
    });

  const close = () => setIsOpen(false);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-current={current ? "page" : undefined}
        className={navItemClass(current || isOpen)}
      >
        Groups
        <ChevronDown
          className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={panelId}
          role="region"
          aria-label="Your groups"
          className="absolute left-0 top-full z-50 mt-2 max-h-[70vh] w-72 overflow-y-auto rounded-lg border border-light-border bg-light-background p-1.5 shadow-lg"
        >
          {groups.length === 0 ? (
            <p className="px-2 py-2 text-sm text-light-text-secondary">You are not in a group yet.</p>
          ) : (
            <ul>
              {groups.map((group) => {
                const Icon = groupTypeIcons[group.type as keyof typeof groupTypeIcons] || Grid;
                const isGroupOpen = openGroups.has(group.id);
                const Chevron = isGroupOpen ? ChevronDown : ChevronRight;
                return (
                  <li key={group.id}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={isGroupOpen}
                      className={rowClass}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{group.name}</span>
                      <Chevron className="h-4 w-4 shrink-0 text-light-text-secondary" aria-hidden="true" />
                    </button>
                    {isGroupOpen && (
                      <div className="ml-4 border-l border-light-border pl-2">
                        <GroupPeople groupId={group.id} viewerId={viewerId} onNavigate={close} />
                        <Link href={`/groups/${group.id}`} onClick={close} className={quietLinkClass}>
                          Open group page
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-1.5 flex items-center justify-between border-t border-light-border pt-1.5">
            <Link href="/groups" onClick={close} className={quietLinkClass}>
              All groups
            </Link>
            <Link href="/groups/create" onClick={close} className={quietLinkClass}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New group
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function GroupPeople({
  groupId,
  viewerId,
  onNavigate,
}: {
  groupId: string;
  viewerId: string;
  onNavigate: () => void;
}) {
  // Rendered only under an opened group, so mounting is what asks. The answer
  // is kept by the app's query client, and opening the same group again within
  // its stale time asks nothing.
  const { data: result, isPending, isError } = useQuery({
    queryKey: ["group-people", groupId],
    queryFn: () => getGroupById(groupId),
  });

  const note = "px-2 py-1.5 text-xs text-light-text-secondary";

  if (isPending) return <p className={note}>Loading…</p>;

  const members = !isError && result && "data" in result ? result.data?.group_members : undefined;
  if (!members) return <p className={note}>This group&apos;s people could not be loaded.</p>;

  const people = members
    .filter((member) => member.user_id !== viewerId)
    .map((member) => ({
      id: member.user_id,
      avatarUrl: member.user_profiles?.avatar_url ?? null,
      // Named as the site names a person everywhere a profile may be missing.
      name: personName({
        id: member.user_id,
        username: member.user_profiles?.username ?? null,
        displayName: member.user_profiles?.display_name ?? null,
      }),
    }));

  if (people.length === 0) return <p className={note}>No one else is in this group yet.</p>;

  return (
    <ul>
      {people.map((person) => (
        <li key={person.id} className="flex items-center gap-1">
          <Link
            href={`/wishlist/user/${person.id}`}
            onClick={onNavigate}
            aria-label={`${person.name}'s wishlist`}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-sm px-2 py-1.5 transition-colors hover:bg-light-background-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Avatar className="h-6 w-6 text-xs">
              {person.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" />}
              <AvatarFallback>{person.name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-light-text-primary">
              {person.name}
            </span>
            <span className="text-xs text-light-text-secondary">Wishlist</span>
          </Link>
          <Link
            href={`/profile/${person.id}`}
            onClick={onNavigate}
            aria-label={`${person.name}'s profile`}
            className="rounded-sm p-1.5 text-light-text-secondary transition-colors hover:bg-light-background-hover hover:text-light-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <User className="h-4 w-4" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
