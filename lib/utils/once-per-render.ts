import * as React from "react";

/**
 * The same function, run at most once while one page is drawn. A layout and
 * the page under it are drawn together for one request, and a second call
 * from either gets the first call's answer (the same promise) instead of
 * asking the database again. This is React's `cache`; see "Reusing data with
 * React.cache" in node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md.
 *
 * Only while a page is drawn. Called from a server action or an API route
 * there is no render to share within, and the function runs every time: so
 * nothing read before a write is handed back after it, and a page drawn again
 * after an action reads afresh.
 *
 * Next.js draws pages with its own copy of React, which has `cache`. The
 * React this repository installs, and so the one its tests load, is 18 and
 * has none; there the function is handed back as it is.
 *
 * For a function of no arguments, or of strings and numbers: React tells two
 * calls apart by their arguments, an object by identity.
 */
export function oncePerRender<F extends (...args: never[]) => unknown>(fn: F): F {
  const cache = (React as unknown as { cache?: (fn: F) => F }).cache;
  return typeof cache === "function" ? cache(fn) : fn;
}
