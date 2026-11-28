"use server";

import { createClient } from "@/lib/supabase/server";
import { calculateRelevance, eitherContains, sortAndLimitResults, groupResultsByType } from "./searchUtils";

import { getUserId } from "@/lib/auth/require-auth";
export type SearchResultType = "group" | "wishlist" | "gift" | "exchange" | "person" | "tracked_gift" | "recipient";

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  description?: string | null;
  // Each kind of result carries its own fields here, and the search results'
  // components read them by kind.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  metadata?: Record<string, any>;
  url: string;
  relevanceScore?: number;
}

export async function searchSite(query: string): Promise<SearchResult[]> {
  if (!query || query.trim().length < 2) {
    return [];
  }

  const supabase = await createClient();
  const userId = await getUserId();

  if (!userId) {
    return [];
  }

  const searchTerm = `%${query.toLowerCase()}%`;
  const results: SearchResult[] = [];

  // Calculate date 30 days from now for upcoming events
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

  try {
    // Search People (users in shared groups)
    const { data: people } = await supabase
      .from("user_profiles")
      .select(`
        id,
        username,
        display_name,
        avatar_url
      `)
      .neq("id", userId)
      .or(eitherContains("username", "display_name", query));

    if (people) {
      // Filter to only people in shared groups
      for (const person of people) {
        const { data: sharedGroups } = await supabase.rpc("get_shared_groups", {
          user_a: userId,
          user_b: person.id,
        });

        if (sharedGroups && sharedGroups.length > 0) {
          const relevanceScore = Math.max(
            calculateRelevance(person.username || "", query),
            calculateRelevance(person.display_name || "", query)
          );

          results.push({
            id: person.id,
            type: "person",
            title: person.display_name || person.username,
            description: person.username !== person.display_name ? `@${person.username}` : null,
            metadata: {
              avatar_url: person.avatar_url,
              shared_groups: sharedGroups.length,
              // The second place a person's row leads; see `url` below.
              profile_url: `/profile/${person.id}`,
            },
            // Their wishlist, not their profile: on a gift site that is what
            // a search for a person is nearly always after, and the profile
            // page used to be a dead end on the way to it. The row offers the
            // profile beside it (SearchResultItem).
            url: `/wishlist/user/${person.id}`,
            relevanceScore,
          });
        }
      }
    }

    // Search Groups
    const { data: groups } = await supabase
      .from("group_members")
      .select(`
        groups (
          id,
          name,
          description,
          type
        )
      `)
      .eq("user_id", userId)
      .ilike("groups.name", searchTerm);

    if (groups) {
      groups.forEach((membership) => {
        if (membership.groups) {
          const relevanceScore = calculateRelevance(membership.groups.name, query);
          results.push({
            id: membership.groups.id,
            type: "group",
            title: membership.groups.name,
            description: membership.groups.description,
            metadata: { type: membership.groups.type },
            url: `/groups/${membership.groups.id}`,
            relevanceScore,
          });
        }
      });
    }

    // Search Wishlist Items
    const { data: wishlistItems } = await supabase
      .from("wishlist_items")
      .select("id, title, description, price, url")
      .eq("user_id", userId)
      .or(eitherContains("title", "description", query));

    if (wishlistItems) {
      wishlistItems.forEach((item) => {
        const relevanceScore = Math.max(
          calculateRelevance(item.title, query),
          calculateRelevance(item.description || "", query)
        );
        results.push({
          id: item.id,
          type: "wishlist",
          title: item.title,
          description: item.description,
          metadata: { price: item.price, url: item.url },
          url: `/wishlist`,
          relevanceScore,
        });
      });
    }

    // Search Group Gifts
    const { data: groupGifts } = await supabase
      .from("group_gifts")
      .select(`
        id,
        name,
        description,
        target_amount,
        groups (
          id,
          name
        )
      `)
      .or(eitherContains("name", "description", query));

    if (groupGifts) {
      groupGifts.forEach((gift) => {
        const relevanceScore = Math.max(
          calculateRelevance(gift.name, query),
          calculateRelevance(gift.description || "", query)
        );
        results.push({
          id: gift.id,
          type: "gift",
          title: gift.name,
          description: gift.description,
          metadata: {
            target_amount: gift.target_amount,
            group: gift.groups?.name,
          },
          url: `/gifts/${gift.id}`,
          relevanceScore,
        });
      });
    }

    // Search Gift Exchanges (filter for upcoming events in next 30 days)
    const { data: exchanges } = await supabase
      .from("gift_exchanges")
      .select(`
        id,
        name,
        description,
        exchange_date,
        registration_deadline,
        is_active,
        groups (
          id,
          name
        )
      `)
      .or(eitherContains("name", "description", query))
      .gte("exchange_date", new Date().toISOString())
      .lte("exchange_date", thirtyDaysFromNow.toISOString())
      .eq("is_active", true);

    if (exchanges) {
      exchanges.forEach((exchange) => {
        const relevanceScore = Math.max(
          calculateRelevance(exchange.name, query),
          calculateRelevance(exchange.description || "", query)
        );

        // The query keeps only exchanges dated within the next 30 days, so
        // each has a date.
        const exchangeDate = new Date(exchange.exchange_date as string);
        const daysUntil = Math.ceil(
          (exchangeDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
        );

        results.push({
          id: exchange.id,
          type: "exchange",
          title: exchange.name,
          description: exchange.description,
          metadata: {
            exchange_date: exchange.exchange_date,
            registration_deadline: exchange.registration_deadline,
            days_until: daysUntil,
            group: exchange.groups?.name,
          },
          url: `/gift-exchange/${exchange.id}`,
          relevanceScore,
        });
      });
    }

    // Search Tracked Gifts (private gift tracker)
    const { data: trackedGifts } = await supabase
      .from("tracked_gifts")
      .select(`
        id,
        recipient_id,
        name,
        description,
        price,
        status,
        occasion,
        gift_recipients (
          id,
          name
        )
      `)
      .eq("user_id", userId)
      .eq("is_archived", false)
      .or(eitherContains("name", "description", query));

    if (trackedGifts) {
      trackedGifts.forEach((gift) => {
        const relevanceScore = Math.max(
          calculateRelevance(gift.name, query),
          calculateRelevance(gift.description || "", query)
        );
        results.push({
          id: gift.id,
          type: "tracked_gift",
          title: gift.name,
          description: gift.description,
          metadata: {
            price: gift.price,
            status: gift.status,
            occasion: gift.occasion,
            recipient_id: gift.recipient_id,
            recipient_name: gift.gift_recipients?.name,
          },
          url: `/gift-tracker/${gift.recipient_id}/${gift.id}`,
          relevanceScore,
        });
      });
    }

    // Search Gift Tracker Recipients
    const { data: recipients } = await supabase
      .from("gift_recipients")
      .select(`
        id,
        name,
        notes,
        tracked_gifts (
          id
        )
      `)
      .eq("user_id", userId)
      .eq("is_archived", false)
      .ilike("name", searchTerm);

    if (recipients) {
      recipients.forEach((recipient) => {
        const relevanceScore = calculateRelevance(recipient.name, query);
        const giftCount = recipient.tracked_gifts?.length || 0;
        results.push({
          id: recipient.id,
          type: "recipient",
          title: recipient.name,
          description: recipient.notes,
          metadata: {
            gift_count: giftCount,
          },
          url: `/gift-tracker/${recipient.id}`,
          relevanceScore,
        });
      });
    }
  } catch (error) {
    console.error("Search error:", error);
  }

  // Group by type, sort by relevance, and limit to 5 per type
  const groupedResults = groupResultsByType(results);
  const limitedResults: SearchResult[] = [];

  for (const type in groupedResults) {
    const typeResults = sortAndLimitResults(groupedResults[type as SearchResultType], 5);
    limitedResults.push(...typeResults);
  }

  return limitedResults;
}
