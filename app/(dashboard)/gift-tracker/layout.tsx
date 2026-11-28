import { TrackerSync } from "@/components/gift-tracking/TrackerSync";

/**
 * Every gift tracker page: the person's claims are brought into the tracker once, when they come into it
 * (TrackerSync), so each page under it shows them without doing that itself.
 */
export default function GiftTrackerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TrackerSync />
      {children}
    </>
  );
}
