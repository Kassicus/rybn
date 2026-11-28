"use server";

import { refresh } from "next/cache";
import { getUserId } from "@/lib/auth/require-auth";
import { todayISO } from "@/lib/claims/active";
import { bringTrackerUpToDate } from "@/lib/gift-tracking/tracker-sync";
import { createGiftStore } from "@/lib/mobile/gift-store-live";

/**
 * Brings the caller's claims into their gift tracker: what the site's tracker asks for once, when it opens
 * (components/gift-tracking/TrackerSync.tsx), and what the app does before every route that shows gifts.
 *
 * It is an action, called after the page is drawn, because it writes: a page must not change the database while it
 * renders. When it wrote something the page is drawn again (refresh), so the gifts it filed appear without a reload;
 * when it did not, nothing is redrawn.
 *
 * A failure is logged and answered as a plain sentence. Nothing shows it: the tracker is then simply as it was.
 */
export async function syncGiftTracker(): Promise<
  { changed: boolean } | { error: string }
> {
  const userId = await getUserId();
  if (!userId) {
    return { error: "Not authenticated" };
  }

  let changed: boolean;
  try {
    const store = await createGiftStore(userId);
    changed = await bringTrackerUpToDate(store, todayISO());
  } catch (e) {
    console.error("syncGiftTracker: the tracker was not brought up to date", e);
    return { error: "Failed to update your Gift Tracker. Please try again." };
  }

  if (changed) {
    refresh();
  }

  return { changed };
}
