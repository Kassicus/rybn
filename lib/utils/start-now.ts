/**
 * A read begun now and awaited further down, so it overlaps the work in between instead of waiting behind it:
 *
 *   const reading = startNow(upcomingForCaller());   // asked for now
 *   await reconcileGifts(store, today);              // while this runs
 *   const upcoming = await reading;                  // answered here, as it was when the two ran in a row
 *
 * The code still awaits in its old order, so when several things fail it is the same one that is reported as when
 * they ran one after another. That is the difference from Promise.all, which reports whichever failed first.
 *
 * Hands back the same promise. All it adds is that a failure nobody comes back for (an earlier step threw, or the
 * request answered early) is not reported as an unhandled rejection; awaited, the failure throws as it always did.
 */
export function startNow<T>(reading: Promise<T>): Promise<T> {
  reading.catch(() => {});
  return reading;
}
