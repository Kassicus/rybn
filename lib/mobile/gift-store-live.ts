import { createClient } from "@/lib/supabase/server";
import type { GiftStatus } from "@/lib/schemas/gift-tracking";
import { resolveStoredImageValue } from "@/lib/storage/image-value";
import { startNow } from "@/lib/utils/start-now";
import { readVisibleMarks } from "@/lib/wishlist/marks";
import { failure, type DbError } from "./database";
import type { GiftPatch, GiftStore, NewGift } from "./gift-store";
import type { ClaimRow, RecipientNotes, RecipientRow, StoredGift } from "./gifts";
import type { PersonRow } from "./occasions";

const GIFT_COLUMNS =
  "id, recipient_id, name, description, photo_url, product_link, price, status, wishlist_item_id, from_list, occasion_id, season_year, notes, is_archived, created_at, updated_at";
const RECIPIENT_COLUMNS = "id, name, person_id";
const RECIPIENT_NOTES_COLUMNS = "id, person_id, notes";
const CLAIM_COLUMNS =
  "item_id, occasion_id, claimed_at, occasions ( occasion_date ), wishlist_items ( id, user_id, title, description, url, price, image_url )";
const OWNER_COLUMNS = "id, username, display_name, avatar_url";

/** The clash an insert or update reported, by the index it names; null for anything else. */
function clashOf(error: DbError, indexes: Record<string, string>): string | null {
  if (error.code !== "23505") return null;
  for (const [index, clash] of Object.entries(indexes)) {
    if (error.message.includes(index)) return clash;
  }
  return null;
}

const PAGE = 1000;
const OWNER_CHUNK = 200;

type Page<T> = PromiseLike<{ data: T[] | null; error: DbError | null }>;

/** The hosted API answers at most 1000 rows a request: ask in pages until one comes back short. */
async function readAll<T>(method: string, page: (from: number, to: number) => Page<T>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw failure(method, error);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}

const toGift = (r: StoredGift): StoredGift => ({
  id: r.id,
  recipient_id: r.recipient_id,
  name: r.name,
  description: r.description,
  photo_url: r.photo_url,
  product_link: r.product_link,
  price: r.price,
  status: r.status,
  wishlist_item_id: r.wishlist_item_id,
  from_list: r.from_list,
  occasion_id: r.occasion_id,
  season_year: r.season_year,
  notes: r.notes,
  is_archived: r.is_archived,
  created_at: r.created_at,
  updated_at: r.updated_at,
});

const toRecipient = (r: RecipientRow): RecipientRow => ({ id: r.id, name: r.name, person_id: r.person_id });
const toRecipientNotes = (r: RecipientNotes): RecipientNotes => ({ id: r.id, person_id: r.person_id, notes: r.notes });

interface ClaimDbRow {
  item_id: string;
  occasion_id: string | null;
  claimed_at: string;
  occasions: { occasion_date: string } | null;
  wishlist_items: {
    id: string;
    user_id: string;
    title: string;
    description: string | null;
    url: string | null;
    price: number | null;
    image_url: string | null;
  } | null;
}

/** The caller's own client keeps every query to their rows under RLS; each is also filtered to them. */
export async function createGiftStore(userId: string): Promise<GiftStore> {
  const supabase = await createClient();

  /** A refusal throws: a picture value that is not an outside address or the caller's own path is never written. */
  function storedPhoto(method: string, value: string | null | undefined) {
    const r = resolveStoredImageValue(value, userId);
    if (!r.ok) throw new Error(`${method} failed: ${r.error}`);
    return r.value;
  }

  return {
    /**
     * The caller's active claims, each with its item as the caller may still see it (null when they cannot) and
     * whether that item is bought, from one visible_item_marks() call for the items that came back.
     */
    async activeClaims() {
      const rows = await readAll<ClaimDbRow>(
        "activeClaims",
        (a, b) =>
          supabase
            .from("wishlist_claims")
            .select(CLAIM_COLUMNS)
            .eq("claimed_by", userId)
            .is("released_at", null)
            .order("item_id", { ascending: true })
            .range(a, b) as unknown as Page<ClaimDbRow>,
      );

      const readOwners = async () => {
        const ownerIds = [...new Set(rows.flatMap((r) => (r.wishlist_items ? [r.wishlist_items.user_id] : [])))];
        const found = new Map<string, PersonRow>();
        for (let i = 0; i < ownerIds.length; i += OWNER_CHUNK) {
          const { data: people, error: peopleError } = await supabase
            .from("user_profiles")
            .select(OWNER_COLUMNS)
            .in("id", ownerIds.slice(i, i + OWNER_CHUNK));
          if (peopleError) throw failure("activeClaims", peopleError);
          for (const p of people ?? []) {
            found.set(p.id, { id: p.id, username: p.username, display_name: p.display_name, avatar_url: p.avatar_url });
          }
        }
        return found;
      };

      // The items' marks and their owners both need only the claims that came back: asked for together. The marks are
      // answered for first, as when the two were read in a row.
      const marking = readVisibleMarks(
        supabase,
        rows.flatMap((r) => (r.wishlist_items ? [r.wishlist_items.id] : [])),
      );
      const owning = startNow(readOwners());
      const read = await marking;
      if ("error" in read) throw failure("activeClaims", read.error);
      const { marks } = read;
      const owners = await owning;

      return rows.map((r): ClaimRow => {
        const item = r.wishlist_items;
        return {
          itemId: r.item_id,
          occasionId: r.occasion_id,
          occasionDate: r.occasions?.occasion_date ?? null,
          claimedAt: r.claimed_at,
          item: item
            ? {
                id: item.id,
                ownerId: item.user_id,
                title: item.title,
                description: item.description,
                url: item.url,
                price: item.price,
                imageValue: item.image_url,
                purchased: marks.get(item.id)?.purchased ?? false,
              }
            : null,
          owner: item ? (owners.get(item.user_id) ?? null) : null,
        };
      });
    },

    async gifts() {
      const rows = await readAll("gifts", (a, b) =>
        supabase
          .from("tracked_gifts")
          .select(GIFT_COLUMNS)
          .eq("user_id", userId)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(a, b),
      );
      return rows.map(toGift);
    },

    async recipients() {
      const rows = await readAll("recipients", (a, b) =>
        supabase
          .from("gift_recipients")
          .select(RECIPIENT_COLUMNS)
          .eq("user_id", userId)
          .order("id", { ascending: true })
          .range(a, b),
      );
      return rows.map(toRecipient);
    },

    async recipientNotes() {
      const rows = await readAll("recipientNotes", (a, b) =>
        supabase
          .from("gift_recipients")
          .select(RECIPIENT_NOTES_COLUMNS)
          .eq("user_id", userId)
          .order("id", { ascending: true })
          .range(a, b),
      );
      return rows.map(toRecipientNotes);
    },

    async insertRecipient(row) {
      const { data, error } = await supabase
        .from("gift_recipients")
        .insert({ user_id: userId, name: row.name, person_id: row.person_id })
        .select(RECIPIENT_COLUMNS)
        .single();
      if (error) {
        const clash = clashOf(error, {
          gift_recipients_one_per_person: "person",
          gift_recipients_user_id_name_key: "name",
        });
        if (clash === "person" || clash === "name") return { ok: false, clash };
        throw failure("insertRecipient", error);
      }
      return { ok: true, row: toRecipient(data) };
    },

    async insertGift(row: NewGift) {
      const photo = storedPhoto("insertGift", row.photo_url);
      const { data, error } = await supabase
        .from("tracked_gifts")
        .insert({ ...row, photo_url: photo, user_id: userId })
        .select(GIFT_COLUMNS)
        .single();
      if (error) {
        if (clashOf(error, { tracked_gifts_one_per_item: "item" }) === "item") return { ok: false, clash: "item" };
        throw failure("insertGift", error);
      }
      return { ok: true, row: toGift(data) };
    },

    async updateGift(id: string, patch: GiftPatch, expect?: { status: GiftStatus }) {
      const { photo_url: photoUrl, ...rest } = patch;
      const write = photoUrl === undefined ? rest : { ...rest, photo_url: storedPhoto("updateGift", photoUrl) };
      let update = supabase.from("tracked_gifts").update(write).eq("id", id).eq("user_id", userId);
      if (expect) update = update.eq("status", expect.status);
      const { data, error } = await update.select(GIFT_COLUMNS).maybeSingle();
      if (error) {
        if (clashOf(error, { tracked_gifts_one_per_item: "item" }) === "item") return { ok: false, clash: "item" };
        throw failure("updateGift", error);
      }
      return data ? { ok: true, row: toGift(data) } : null;
    },

    async deleteGift(id: string, expect?: { status: GiftStatus }) {
      let remove = supabase.from("tracked_gifts").delete().eq("id", id).eq("user_id", userId);
      if (expect) remove = remove.eq("status", expect.status);
      const { error } = await remove;
      if (error) throw failure("deleteGift", error);
    },
  };
}
