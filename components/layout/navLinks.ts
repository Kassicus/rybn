import { cn } from "@/lib/utils";

/** What the top bar knows of a group: enough to name it and link to it. */
export interface NavGroup {
  id: string;
  name: string;
  type: string;
}

/** The pages the top bar links to on wide screens, after Groups, in order. */
export const NAV_LINKS = [
  { href: "/wishlist", label: "My Wishlist" },
  { href: "/gift-tracker", label: "Gift Tracker" },
  { href: "/gifts", label: "Group Gifts" },
  { href: "/gift-exchange", label: "Exchanges" },
] as const;

export const GROUPS_HREF = "/groups";

/**
 * Whether the page at `pathname` belongs to the link at `href`: the link's own
 * address, or anything under it. Compared a whole segment at a time, so
 * /gift-tracker is not under /gifts.
 *
 * Somebody else's wishlist lives at /wishlist/user/[id], under the address of
 * the viewer's own. It is not "My Wishlist", so it marks nothing.
 */
export function isCurrent(pathname: string, href: string): boolean {
  if (href === "/wishlist" && pathname.startsWith("/wishlist/user/")) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The viewer's groups as the top bar may have them.
 *
 * getMyGroups() answers what the Groups page needs, each group's invite code
 * included. The bar is a client component, so every prop it is handed is
 * written into the HTML of every signed-in page; it gets the three fields it
 * shows and no more.
 */
export function navGroups(
  groups: ReadonlyArray<{ id?: string | null; name?: string | null; type?: string | null }>,
): NavGroup[] {
  return groups.flatMap((group) =>
    group.id && group.name ? [{ id: group.id, name: group.name, type: group.type ?? "custom" }] : [],
  );
}

/** One look for every entry of the bar, link or menu button; `current` is the page that is open. */
export function navItemClass(current: boolean): string {
  return cn(
    "inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-3 py-2 text-sm font-medium transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
    current
      ? "bg-primary-50 text-primary"
      : "text-light-text-secondary hover:bg-light-background-hover hover:text-light-text-primary",
  );
}
