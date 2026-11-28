"use client";

import { useEffect } from "react";
import { syncGiftTracker } from "@/lib/actions/tracker-sync";

/**
 * Asks the server, once when the gift tracker opens, to bring the person's claims into it: items claimed before
 * claiming filed them by itself, items claimed in the app, and gifts whose item has since been marked bought.
 *
 * It sits in the tracker's layout, so it runs when someone comes into the tracker and not again as they move between
 * its pages. It draws nothing and shows no failure: the server redraws the page itself when it filed something
 * (syncGiftTracker), and otherwise the tracker is simply as it was.
 */
export function TrackerSync() {
  useEffect(() => {
    syncGiftTracker().catch(() => {
      // The request itself failed (offline, or the page was left). The next time the tracker opens asks again.
    });
  }, []);

  return null;
}
