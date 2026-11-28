"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { GroupsMenu } from "./GroupsMenu";
import { GROUPS_HREF, NAV_LINKS, isCurrent, navItemClass, type NavGroup } from "./navLinks";

interface MainNavProps {
  groups: NavGroup[];
  viewerId: string;
  className?: string;
}

/**
 * The page links of the top bar on wide screens: Groups, a menu, then the
 * pages the dashboard's cards lead to. The entry of the page that is open is
 * marked. Narrower screens keep the menu button and its drawer; the caller
 * decides where this shows.
 */
export function MainNav({ groups, viewerId, className }: MainNavProps) {
  const pathname = usePathname() ?? "";

  return (
    <nav aria-label="Main" className={cn("items-center gap-1", className)}>
      <GroupsMenu groups={groups} viewerId={viewerId} current={isCurrent(pathname, GROUPS_HREF)} />
      {NAV_LINKS.map((link) => {
        const current = isCurrent(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className={navItemClass(current)}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
