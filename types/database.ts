import type { StoredImageValue } from "./stored-image";

// The two image columns below are declared as StoredImageValue in their Insert
// and Update shapes, not as plain strings. That is deliberate and load-bearing,
// not a typo: it is what makes "a write path forgot the image guard" a compile
// error rather than something a reviewer has to catch. See types/stored-image.ts
// for why, and lib/storage/image-value.ts for the only cast that produces one.
//
// If you regenerate this file, re-apply the four annotations. The tripwire
// assertions in lib/storage/image-value.ts fail to compile if you do not.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      gift_recipients: {
        Row: {
          id: string
          user_id: string
          name: string
          notes: string | null
          is_archived: boolean
          created_at: string
          updated_at: string
          person_id: string | null
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          notes?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
          person_id?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          notes?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
          person_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gift_recipients_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_recipients_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      tracked_gifts: {
        Row: {
          id: string
          user_id: string
          recipient_id: string
          name: string
          description: string | null
          photo_url: string | null
          product_link: string | null
          price: number | null
          status: "planned" | "ordered" | "arrived" | "wrapped" | "given"
          status_changed_at: string
          occasion: string | null
          season_year: number
          notes: string | null
          is_archived: boolean
          created_at: string
          updated_at: string
          wishlist_item_id: string | null
          from_list: boolean
          occasion_id: string | null
        }
        Insert: {
          id?: string
          user_id: string
          recipient_id: string
          name: string
          description?: string | null
          photo_url?: StoredImageValue | null
          product_link?: string | null
          price?: number | null
          status?: "planned" | "ordered" | "arrived" | "wrapped" | "given"
          status_changed_at?: string
          occasion?: string | null
          season_year?: number
          notes?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
          wishlist_item_id?: string | null
          from_list?: boolean
          occasion_id?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          recipient_id?: string
          name?: string
          description?: string | null
          photo_url?: StoredImageValue | null
          product_link?: string | null
          price?: number | null
          status?: "planned" | "ordered" | "arrived" | "wrapped" | "given"
          status_changed_at?: string
          occasion?: string | null
          season_year?: number
          notes?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
          wishlist_item_id?: string | null
          from_list?: boolean
          occasion_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tracked_gifts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_gifts_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "gift_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_gifts_wishlist_item_id_fkey"
            columns: ["wishlist_item_id"]
            isOneToOne: false
            referencedRelation: "wishlist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_gifts_occasion_id_fkey"
            columns: ["occasion_id"]
            isOneToOne: false
            referencedRelation: "occasions"
            referencedColumns: ["id"]
          }
        ]
      }
      date_notifications: {
        Row: {
          id: string
          notified_user_id: string
          celebrant_id: string
          field_name: string
          group_id: string
          celebration_date: string
          notification_year: number
          email_sent: boolean
          email_sent_at: string | null
          banner_shown: boolean
          banner_dismissed: boolean
          banner_dismissed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          notified_user_id: string
          celebrant_id: string
          field_name: string
          group_id: string
          celebration_date: string
          notification_year: number
          email_sent?: boolean
          email_sent_at?: string | null
          banner_shown?: boolean
          banner_dismissed?: boolean
          banner_dismissed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          notified_user_id?: string
          celebrant_id?: string
          field_name?: string
          group_id?: string
          celebration_date?: string
          notification_year?: number
          email_sent?: boolean
          email_sent_at?: string | null
          banner_shown?: boolean
          banner_dismissed?: boolean
          banner_dismissed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "date_notifications_celebrant_id_fkey"
            columns: ["celebrant_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_notifications_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "date_notifications_notified_user_id_fkey"
            columns: ["notified_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      gift_exchange_participants: {
        Row: {
          id: string
          exchange_id: string
          user_id: string
          opted_in: boolean
          assigned_to: string | null
          wishlist_shared: boolean
          gift_sent: boolean
          gift_received: boolean
          notes: string | null
          preferences: string | null
          joined_at: string
        }
        Insert: {
          id?: string
          exchange_id: string
          user_id: string
          opted_in?: boolean
          assigned_to?: string | null
          wishlist_shared?: boolean
          gift_sent?: boolean
          gift_received?: boolean
          notes?: string | null
          preferences?: string | null
          joined_at?: string
        }
        Update: {
          id?: string
          exchange_id?: string
          user_id?: string
          opted_in?: boolean
          assigned_to?: string | null
          wishlist_shared?: boolean
          gift_sent?: boolean
          gift_received?: boolean
          notes?: string | null
          preferences?: string | null
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_exchange_participants_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_exchange_participants_exchange_id_fkey"
            columns: ["exchange_id"]
            isOneToOne: false
            referencedRelation: "gift_exchanges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_exchange_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      gift_exchanges: {
        Row: {
          id: string
          group_id: string
          name: string
          description: string | null
          exchange_type: string
          budget_min: number | null
          budget_max: number | null
          exchange_date: string | null
          exchange_location: string | null
          exchange_details: string | null
          registration_deadline: string | null
          is_active: boolean
          assignments_generated: boolean
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          group_id: string
          name: string
          description?: string | null
          exchange_type?: string
          budget_min?: number | null
          budget_max?: number | null
          exchange_date?: string | null
          exchange_location?: string | null
          exchange_details?: string | null
          registration_deadline?: string | null
          is_active?: boolean
          assignments_generated?: boolean
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          name?: string
          description?: string | null
          exchange_type?: string
          budget_min?: number | null
          budget_max?: number | null
          exchange_date?: string | null
          exchange_location?: string | null
          exchange_details?: string | null
          registration_deadline?: string | null
          is_active?: boolean
          assignments_generated?: boolean
          created_by?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_exchanges_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_exchanges_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          }
        ]
      }
      group_gift_members: {
        Row: {
          id: string
          group_gift_id: string
          user_id: string
          contribution_amount: number
          has_paid: boolean
          joined_at: string
        }
        Insert: {
          id?: string
          group_gift_id: string
          user_id: string
          contribution_amount?: number
          has_paid?: boolean
          joined_at?: string
        }
        Update: {
          id?: string
          group_gift_id?: string
          user_id?: string
          contribution_amount?: number
          has_paid?: boolean
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_gift_members_group_gift_id_fkey"
            columns: ["group_gift_id"]
            isOneToOne: false
            referencedRelation: "group_gifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_gift_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      group_gift_recipients: {
        Row: {
          group_gift_id: string
          user_id: string
          created_at: string
        }
        Insert: {
          group_gift_id: string
          user_id: string
          created_at?: string
        }
        Update: {
          group_gift_id?: string
          user_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_gift_recipients_group_gift_id_fkey"
            columns: ["group_gift_id"]
            isOneToOne: false
            referencedRelation: "group_gifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_gift_recipients_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      group_gifts: {
        Row: {
          id: string
          group_id: string
          name: string
          description: string | null
          target_user_id: string | null
          target_amount: number | null
          current_amount: number
          is_active: boolean
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          group_id: string
          name: string
          description?: string | null
          target_user_id?: string | null
          target_amount?: number | null
          current_amount?: number
          is_active?: boolean
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          name?: string
          description?: string | null
          target_user_id?: string | null
          target_amount?: number | null
          current_amount?: number
          is_active?: boolean
          created_by?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_gifts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_gifts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_gifts_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      group_members: {
        Row: {
          id: string
          group_id: string
          user_id: string
          role: "owner" | "admin" | "member"
          joined_at: string
        }
        Insert: {
          id?: string
          group_id: string
          user_id: string
          role?: "owner" | "admin" | "member"
          joined_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          user_id?: string
          role?: "owner" | "admin" | "member"
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      groups: {
        Row: {
          id: string
          name: string
          description: string | null
          type: "family" | "friends" | "work" | "custom"
          invite_code: string
          settings: Json
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          type?: "family" | "friends" | "work" | "custom"
          invite_code: string
          settings?: Json
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          description?: string | null
          type?: "family" | "friends" | "work" | "custom"
          invite_code?: string
          settings?: Json
          created_by?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      invitations: {
        Row: {
          id: string
          group_id: string
          email: string
          invited_by: string
          accepted: boolean
          accepted_at: string | null
          token: string
          expires_at: string
          created_at: string
        }
        Insert: {
          id?: string
          group_id: string
          email: string
          invited_by: string
          accepted?: boolean
          accepted_at?: string | null
          token: string
          expires_at: string
          created_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          email?: string
          invited_by?: string
          accepted?: boolean
          accepted_at?: string | null
          token?: string
          expires_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      // Gift-giving events. Two shapes share this table (see
      // 20260910100000_occasions_schema.sql): birthday/anniversary rows key on
      // celebrant_id with group_id null, and group_date rows key on group_id
      // (with name required) and celebrant_id null. Phase 1 only ever wrote
      // group_date rows here, by hand -- birthdays/anniversaries derived at
      // read time via get_upcoming_occasions() and, as of phase 2, also
      // materialize into this table via get_or_create_occasion() (see the
      // Functions block below) the first time an owner tags an item for one.
      // occasion_year is a generated column (extract(year from
      // occasion_date)), so it cannot be written directly.
      //
      // NAME COLLISION: tracked_gifts.occasion below is unrelated free text
      // in the private gift tracker -- not a foreign key, nothing to do with
      // this table.
      occasions: {
        Row: {
          id: string
          group_id: string | null
          kind: "birthday" | "anniversary" | "group_date"
          name: string | null
          occasion_date: string
          occasion_year: number
          celebrant_id: string | null
          // The confirmed anniversary-link partner sharing this occasion with
          // celebrant_id, when one exists (Task 2, 20260912000002_occasion_
          // partner.sql). Nullable, and null for every birthday and
          // group_date row -- see occasions_partner_requires_celebrant and
          // occasions_partner_not_self (20260912000004) for the CHECKs that
          // constrain it.
          partner_id: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          // Whether a group_date is for chosen people (true) or for everyone
          // in its group (false, the default); who they are is in
          // occasion_people below. It stays true when every chosen person
          // has gone. Only a group_date can be true
          // (occasions_chosen_people_group_date). Set by add_group_date()
          // when a date is added and by set_group_date_people() after
          // (20261127000000_dates_for_people.sql).
          for_chosen_people: boolean
        }
        Insert: {
          id?: string
          group_id?: string | null
          kind: "birthday" | "anniversary" | "group_date"
          name?: string | null
          occasion_date: string
          occasion_year?: never
          celebrant_id?: string | null
          partner_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          for_chosen_people?: boolean
        }
        Update: {
          id?: string
          group_id?: string | null
          kind?: "birthday" | "anniversary" | "group_date"
          name?: string | null
          occasion_date?: string
          occasion_year?: never
          celebrant_id?: string | null
          partner_id?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          for_chosen_people?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "occasions_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "occasions_celebrant_id_fkey"
            columns: ["celebrant_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "occasions_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "occasions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      // Who a group_date marked for_chosen_people is for: one row for each
      // chosen person still in the date's group
      // (20261127000000_dates_for_people.sql). PK is (occasion_id, user_id).
      // Both foreign keys span two columns and are ON DELETE CASCADE:
      // occasion_people_date ties a row to its date and that date's group
      // (occasions (id, group_id)), and occasion_people_member to the
      // person's membership of that group (group_members (group_id,
      // user_id)), so a row goes when the date is deleted, when the person
      // leaves the group or their profile is deleted, or when the group is
      // deleted. There is no foreign key to user_profiles.
      //
      // A member of the group reads its dates' rows; nobody else reads any.
      // authenticated may select only: rows are written by
      // set_group_date_people() in the Functions block below.
      occasion_people: {
        Row: {
          occasion_id: string
          group_id: string
          user_id: string
          created_at: string
        }
        Insert: {
          occasion_id: string
          group_id: string
          user_id: string
          created_at?: string
        }
        Update: {
          occasion_id?: string
          group_id?: string
          user_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "occasion_people_date"
            columns: ["occasion_id", "group_id"]
            isOneToOne: false
            referencedRelation: "occasions"
            referencedColumns: ["id", "group_id"]
          },
          {
            foreignKeyName: "occasion_people_member"
            columns: ["group_id", "user_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["group_id", "user_id"]
          }
        ]
      }
      // A pair of people who share one anniversary (Task 1,
      // 20260912000000_anniversary_links.sql). user_a is always the
      // lexicographically smaller id (CHECK anniversary_links_canonical) --
      // occasions for the pair materialize under user_a. Only
      // status = 'confirmed' counts as linked; 'pending' is a request
      // awaiting the other participant. Readable only by its two
      // participants (RLS); writes go through the SECURITY DEFINER RPCs
      // below, never directly.
      anniversary_links: {
        Row: {
          id: string
          user_a: string
          user_b: string
          status: string
          initiated_by: string
          agreed_date: string
          created_at: string
          confirmed_at: string | null
        }
        Insert: {
          id?: string
          user_a: string
          user_b: string
          status?: string
          initiated_by: string
          agreed_date: string
          created_at?: string
          confirmed_at?: string | null
        }
        Update: {
          id?: string
          user_a?: string
          user_b?: string
          status?: string
          initiated_by?: string
          agreed_date?: string
          created_at?: string
          confirmed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anniversary_links_user_a_fkey"
            columns: ["user_a"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anniversary_links_user_b_fkey"
            columns: ["user_b"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anniversary_links_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      // Membership side table for anniversary_links (Task 1,
      // 20260912000001_anniversary_link_members.sql): one row per person
      // currently in a CONFIRMED link. The primary key on user_id enforces
      // "at most one confirmed link per person, either side" for
      // authenticated callers, since confirm_anniversary_link is the only
      // authenticated-reachable writer of anniversary_links.status and
      // always inserts here in the same transaction as the flip.
      anniversary_link_members: {
        Row: {
          user_id: string
          link_id: string
        }
        Insert: {
          user_id: string
          link_id: string
        }
        Update: {
          user_id?: string
          link_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "anniversary_link_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anniversary_link_members_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "anniversary_links"
            referencedColumns: ["id"]
          }
        ]
      }
      // The rate-limit ledger behind the link-preview fetcher. RLS is on with no
      // policies at all, so only the service-role client (lib/supabase/admin.ts)
      // can see or write these rows -- a user must not be able to read, and
      // above all must not be able to delete, the counter that bounds them.
      // Which is also why there is no FK on user_id; see Relationships below.
      link_fetch_log: {
        Row: {
          id: string
          user_id: string
          fetched_at: string
        }
        Insert: {
          id?: string
          user_id: string
          fetched_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          fetched_at?: string
        }
        // No relationships, deliberately. `user_id` is an opaque Clerk id and
        // NOT a foreign key (migration 20260826000000): the ledger counts
        // fetches, and a person's rows stay for the length of the window
        // whatever happens to their profile row. The table itself is dropped
        // by migration 20260910000000.
        Relationships: []
      }
      messages: {
        Row: {
          id: string
          group_gift_id: string
          user_id: string
          content: string
          attachment_url: string | null
          is_edited: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          group_gift_id: string
          user_id: string
          content: string
          attachment_url?: string | null
          is_edited?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          group_gift_id?: string
          user_id?: string
          content?: string
          attachment_url?: string | null
          is_edited?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_group_gift_id_fkey"
            columns: ["group_gift_id"]
            isOneToOne: false
            referencedRelation: "group_gifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      profile_info: {
        Row: {
          id: string
          user_id: string
          category: "sizes" | "preferences" | "vehicles" | "personal" | "dates"
          field_name: string
          field_value: string | null
          privacy_settings: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          category: "sizes" | "preferences" | "vehicles" | "personal" | "dates"
          field_name: string
          field_value?: string | null
          privacy_settings?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          category?: "sizes" | "preferences" | "vehicles" | "personal" | "dates"
          field_name?: string
          field_value?: string | null
          privacy_settings?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_info_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      // Each person's choice of which kinds of group may see their profile
      // fields (20261112000000_profile_visibility.sql): one row per person,
      // keyed on user_id. No row means all four kinds, a new field's
      // default. The Settings page writes the choice onto every
      // profile_info field, and the website's profile save gives a new field
      // the choice; who can see a field is still decided by the field's own
      // privacy_settings. Read and written by its person only (RLS);
      // authenticated holds no DELETE, so a row goes only with its
      // user_profiles row (on delete cascade). The migration's one-time
      // start_profile_visibility() is executable by no API role, so it is
      // not in the Functions block.
      profile_visibility: {
        Row: {
          user_id: string
          visible_to_group_types: ("family" | "friends" | "work" | "custom")[]
        }
        Insert: {
          user_id: string
          visible_to_group_types?: ("family" | "friends" | "work" | "custom")[]
        }
        Update: {
          user_id?: string
          visible_to_group_types?: ("family" | "friends" | "work" | "custom")[]
        }
        Relationships: [
          {
            foreignKeyName: "profile_visibility_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      user_profiles: {
        Row: {
          id: string
          username: string
          display_name: string | null
          avatar_url: string | null
          bio: string | null
          email: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          username: string
          display_name?: string | null
          avatar_url?: string | null
          bio?: string | null
          email?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          username?: string
          display_name?: string | null
          avatar_url?: string | null
          bio?: string | null
          email?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      // Claiming itself moved out of this table in
      // 20260911100003_drop_item_claim_columns.sql -- see wishlist_claims
      // below. claimed_by/claimed_at are gone from Row/Insert/Update and
      // their FK relationship no longer exists.
      wishlist_items: {
        Row: {
          id: string
          user_id: string
          title: string
          description: string | null
          details: Json
          url: string | null
          price: number | null
          image_url: string | null
          priority: "low" | "medium" | "high" | "must-have" | null
          category: string | null
          privacy_settings: Json
          purchased: boolean
          purchased_at: string | null
          out_of_stock_marked_by: string | null
          out_of_stock_marked_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          description?: string | null
          details?: Json
          url?: string | null
          price?: number | null
          image_url?: StoredImageValue | null
          priority?: "low" | "medium" | "high" | "must-have" | null
          category?: string | null
          privacy_settings?: Json
          purchased?: boolean
          purchased_at?: string | null
          out_of_stock_marked_by?: string | null
          out_of_stock_marked_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          description?: string | null
          details?: Json
          url?: string | null
          price?: number | null
          image_url?: StoredImageValue | null
          priority?: "low" | "medium" | "high" | "must-have" | null
          category?: string | null
          privacy_settings?: Json
          purchased?: boolean
          purchased_at?: string | null
          out_of_stock_marked_by?: string | null
          out_of_stock_marked_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          }
        ]
      }
      // Claims, moved off wishlist_items and into their own table
      // (20260911100001_wishlist_claims.sql / 20260911100003_drop_item_claim_
      // columns.sql). ONE ACTIVE CLAIM PER ITEM (wishlist_claims_one_active,
      // a unique index on item_id where released_at is null) -- not one per
      // occasion. occasion_id is nullable and ON DELETE SET NULL: deleting the
      // occasion must not destroy the claim record, and an unscoped claim
      // (occasion_id null) never auto-releases.
      //
      // Writes go through claim_wishlist_item() / release_wishlist_claim()
      // only (see the Functions block below) -- there is no INSERT or UPDATE
      // policy on this table, so a direct write fails closed. SELECT is owner
      // -blind: gated by can_view_wishlist_item() on the parent item AND it
      // excludes the item's own owner outright, so there is no query the
      // owner can write that returns their own items' claims.
      wishlist_claims: {
        Row: {
          id: string
          item_id: string
          occasion_id: string | null
          claimed_by: string
          claimed_at: string
          released_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          item_id: string
          occasion_id?: string | null
          claimed_by: string
          claimed_at?: string
          released_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          item_id?: string
          occasion_id?: string | null
          claimed_by?: string
          claimed_at?: string
          released_at?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_claims_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "wishlist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_claims_occasion_id_fkey"
            columns: ["occasion_id"]
            isOneToOne: false
            referencedRelation: "occasions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_claims_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      // Owner-asserted link between a wishlist item and an occasion it is
      // meant for (20260911000002_wishlist_item_occasions.sql). PK is
      // (item_id, occasion_id) -- there is no surrogate `id` column. Both FKs
      // are ON DELETE CASCADE. created_at was made NOT NULL in
      // 20260911000003_tag_created_at_not_null.sql, after the table's own
      // migration first shipped it nullable.
      //
      // SELECT is gated by the ITEM's visibility (can_view_wishlist_item), not
      // the occasion's. INSERT and DELETE are gated by the item's OWNERSHIP.
      // There is no UPDATE policy at all, deliberately -- a tag has no mutable
      // field; changing which occasion an item is for is a delete plus an
      // insert.
      wishlist_item_occasions: {
        Row: {
          item_id: string
          occasion_id: string
          created_at: string
        }
        Insert: {
          item_id: string
          occasion_id: string
          created_at?: string
        }
        Update: {
          item_id?: string
          occasion_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_item_occasions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "wishlist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_item_occasions_occasion_id_fkey"
            columns: ["occasion_id"]
            isOneToOne: false
            referencedRelation: "occasions"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_view_field: {
        Args: {
          field_owner_id: string
          viewer_id: string
          privacy_settings: Json
        }
        Returns: boolean
      }
      can_view_wishlist_item: {
        Args: {
          item_owner_id: string
          viewer_id: string
          privacy_settings: Json
        }
        Returns: boolean
      }
      get_shared_groups: {
        Args: {
          user_a: string
          user_b: string
        }
        Returns: {
          group_id: string
          group_type: "family" | "friends" | "work" | "custom"
        }[]
      }
      get_upcoming_dates_for_notifications: {
        Args: {
          days_ahead?: number
          target_year?: number
        }
        Returns: {
          celebrant_id: string
          celebrant_username: string
          field_name: string
          field_value: string
          celebration_date: string
          group_id: string
          group_name: string
          group_type: "family" | "friends" | "work" | "custom"
          notified_user_id: string
          notified_user_email: string
        }[]
      }
      get_dates_today_for_user: {
        Args: {
          p_user_id: string
        }
        Returns: {
          celebrant_id: string
          celebrant_username: string
          celebrant_display_name: string | null
          field_name: string
          celebration_date: string
          group_id: string
          group_name: string
          group_type: string
          notification_id: string
          banner_dismissed: boolean
        }[]
      }
      // The invite-code resolver. SECURITY DEFINER, because a group has to be
      // readable by exactly one non-member -- the person holding its code --
      // and the groups SELECT policy is membership-only. Returns at most one
      // row, and deliberately does NOT echo the invite code back.
      find_group_by_invite_code: {
        Args: {
          p_invite_code: string
        }
        Returns: {
          id: string
          name: string
          description: string | null
          type: "family" | "friends" | "work" | "custom"
        }[]
      }
      // The only two ways to become a member of a group. group_members has no
      // INSERT policy (a self-grantable membership was a self-grantable key to
      // nearly everything the schema protects), so joining goes through these.
      // Both pin the new member to requesting_user_id() -- neither takes a
      // user parameter -- and both take a secret rather than an identity.
      //
      // Error codes, verified against the live database:
      //   28000 NOT AUTHENTICATED               -- called with no Clerk JWT
      //   22023 INVALID INVITE CODE             -- join_group_with_code
      //   23505 ALREADY A MEMBER                -- join_group_with_code
      //   22023 INVALID OR EXPIRED INVITATION   -- accept_group_invitation,
      //         raised identically for unknown, expired and already-accepted
      //         tokens; the caller must not be able to tell them apart
      //   23503 group_members_user_id_fkey      -- caller has no user_profiles
      //         row yet (see requireAuthWithProfile in the callers)
      join_group_with_code: {
        Args: {
          p_invite_code: string
        }
        Returns: string
      }
      accept_group_invitation: {
        Args: {
          p_token: string
        }
        Returns: string
      }
      // Every occasion the CALLER may see within p_days_ahead days. Takes NO
      // viewer parameter -- pins to requesting_user_id() internally, the same
      // defence join_group_with_code/accept_group_invitation use. See
      // supabase/migrations/20260910100002_occasions_derivation.sql. Missed
      // when that migration landed; added here so lib/actions/occasions.ts's
      // supabase.rpc() call type-checks against an actual declared function
      // instead of silently widening to `any`.
      //
      // Task 5 (20260912000011_derivation_partner.sql) appended the three
      // partner_* columns after celebrant_display_name: a confirmed
      // anniversary couple both of whose dates the CALLER can see collapses
      // to one row, keyed to the canonical partner, with partner_id/
      // partner_username/partner_display_name populated. Every other row
      // (birthdays, an anniversary the caller can see only one side of, and
      // every group_date) carries null in all three -- the collapse is
      // per-viewer, not global; a caller who can see only one partner's date
      // still gets that person's own unmerged row instead.
      get_upcoming_occasions: {
        Args: {
          p_days_ahead?: number
        }
        Returns: {
          occasion_id: string | null
          kind: "birthday" | "anniversary" | "group_date"
          name: string | null
          occasion_date: string
          celebrant_id: string | null
          celebrant_username: string | null
          celebrant_display_name: string | null
          partner_id: string | null
          partner_username: string | null
          partner_display_name: string | null
          group_id: string | null
          group_name: string | null
        }[]
      }
      // Materializes the CALLER'S OWN celebrated occasion and returns its id
      // (20260911000000_get_or_create_occasion.sql, superseded in place by
      // 20260911000001_get_or_create_occasion_returning.sql -- same signature,
      // an upsert-and-RETURN fix). Takes no subject parameter, deliberately:
      // the caller is always the celebrant. SECURITY DEFINER, pinned to
      // requesting_user_id() internally like join_group_with_code /
      // accept_group_invitation above.
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED   -- called with no Clerk JWT
      //   22023 INVALID p_kind / NO DATE ON FILE -- raised for p_kind =>
      //         'group_date' (group dates are created explicitly, never
      //         materialized) AND for a caller with no such date in
      //         profile_info; the caller cannot and must not need to tell
      //         these apart from the error code alone.
      get_or_create_occasion: {
        Args: {
          p_kind: "birthday" | "anniversary" | "group_date"
        }
        Returns: string
      }
      // Materializes SOMEBODY ELSE'S celebrated occasion -- the counterpart to
      // get_or_create_occasion() above, which only ever materializes the
      // caller's own. claimItem() calls this first so a claim on Mom's item
      // can label itself with Mom's birthday occasion, not the claimer's.
      // (20260911100000_celebrated_occasion_for_claims.sql.) SECURITY
      // DEFINER, gated by can_view_field() against p_celebrant_id's own
      // privacy settings for that date -- a caller who cannot see the date
      // cannot materialize an occasion for it.
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED                -- called with no Clerk JWT
      //   22023 group dates created explicitly    -- p_kind = 'group_date'
      //   22023 no visible % for that person      -- no such date on file, or
      //         the caller may not see it; deliberately the same message for
      //         both, so this is not an existence oracle
      get_or_create_celebrated_occasion: {
        Args: {
          p_celebrant_id: string
          p_kind: "birthday" | "anniversary" | "group_date"
        }
        Returns: string
      }
      // Claims p_item_id for the caller, optionally labelled with
      // p_occasion_id, and returns the new wishlist_claims row's id.
      // SECURITY DEFINER (20260911100002_claim_rpcs.sql). Releases any lapsed
      // claim on the item first (occasion date passed), then inserts --
      // wishlist_claims_one_active is the race backstop.
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED                     -- no Clerk JWT
      //   22023 that item is not available to claim   -- no such item, or not
      //         visible to the caller (same message for both, deliberately)
      //   22023 you cannot claim your own item         -- caller owns the item
      //   22023 that item has already been purchased   -- purchase is terminal
      //   22023 that occasion is not available          -- p_occasion_id given
      //         but not one the caller can see (same message whether it does
      //         not exist or is merely invisible to them)
      //   22023 somebody has already claimed that item -- wishlist_claims_
      //         one_active fired; reported as the product fact, not the
      //         constraint name
      claim_wishlist_item: {
        Args: {
          p_item_id: string
          p_occasion_id: string | null
        }
        Returns: string
      }
      // Releases the CALLER's own active claim on p_item_id. Returns false
      // (not an error) when there was nothing to release -- an unclaim that
      // finds nothing is not exceptional. When it releases a claim it also
      // takes the item's purchased mark off, so a bought item is freed rather
      // than left bought with nobody holding it. SECURITY DEFINER
      // (20260911100002_claim_rpcs.sql, as redefined by
      // 20261205000000_release_frees_a_bought_item.sql).
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED -- no Clerk JWT
      release_wishlist_claim: {
        Args: {
          p_item_id: string
        }
        Returns: boolean
      }
      // Moves the CALLER's own held claim on p_item_id to p_occasion_id, or
      // to no occasion when it is null -- the only way to change a claim's
      // occasion (D12: for a gift from a list, the claim's occasion is the
      // truth). Only a claim that is not released and not lapsed, on an item
      // the caller can still see; the new occasion passes the same gate as
      // claim_wishlist_item's. SECURITY DEFINER
      // (20261111000000_shopping_links.sql).
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED                 -- no Clerk JWT
      //   22023 you no longer hold that item      -- no such claim of the
      //         caller's, or it was released or has lapsed, or the caller
      //         can no longer see the item (one message for all of these)
      //   22023 that occasion is not available    -- p_occasion_id given but
      //         not one the caller can see (same message whether it does not
      //         exist or is merely invisible to them)
      set_claim_occasion: {
        Args: {
          p_item_id: string
          p_occasion_id: string | null
        }
        Returns: undefined
      }
      // Saves the CALLER's choice of which kinds of group may see their
      // profile fields, in one step (20261112000000_profile_visibility.sql):
      // stores the kinds, once each in the enum's order, in
      // profile_visibility, and sets every one of the caller's profile_info
      // rows to exactly those kinds and no group. Both writes happen in the
      // one call, so they succeed or fail together. SECURITY INVOKER:
      // row-level security confines both writes to the caller's own rows.
      // An empty list means only the caller.
      //
      // Error codes, verified against the migration:
      //   28000 NOT AUTHENTICATED -- no Clerk JWT
      //   22023 a null p_kinds    -- nothing is written
      set_profile_visibility: {
        Args: {
          p_kinds: ("family" | "friends" | "work" | "custom")[]
        }
        Returns: undefined
      }
      // Deletes the CALLER's account (20261114000000_delete_account.sql),
      // the only way a profile row is deleted. Each group they are in, made,
      // or made a group gift or exchange in is locked until the transaction
      // ends and passes to its heir: the first other member by role (an
      // owner, then an admin before a member), then the longest-standing,
      // then id. A group with nobody else in it is deleted. Otherwise the
      // heir becomes owner where the caller was; a group the caller was a
      // member of gets a new invite code of generateInviteCode's shape (a
      // group they made but were not in keeps its code); and the heir is
      // recorded as the maker of the group and of each exchange the caller
      // made there. A group gift the caller made goes to its longest-standing
      // contributor who is neither the caller nor the person it is for, or
      // is removed when nobody else is in it but the person it is for, or
      // nobody at all. An exchange not yet held
      // (or with no date) has its matches cleared, to be drawn again. Then
      // the caller's profile is deleted, and the rest of theirs goes by
      // cascade. A second call changes nothing. SECURITY DEFINER; takes no
      // argument, so nobody can name someone else.
      //
      // Error codes, verified against the migration:
      //   28000 not authenticated -- no Clerk JWT
      //   P0001 could not choose a new invite code for a group -- five new
      //         codes in a row were all in use; nothing was deleted, and
      //         trying again draws afresh
      delete_account: {
        Args: never
        Returns: undefined
      }
      // The CALLER's own email and email_preferences from user_profiles
      // (20261115000000_own_contact_and_item_marks.sql): one row, or none
      // when the caller has no profile. SECURITY DEFINER; takes no argument,
      // so it answers only about the caller. Executable by authenticated
      // alone. Raises no error of its own.
      own_contact: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string | null
          email_preferences: Json | null
        }[]
      }
      // For each of p_item_ids the CALLER can see and does not own, whether
      // it is bought and who marked it out of stock
      // (20261115000000_own_contact_and_item_marks.sql). The caller sees an
      // item on the terms of the wishlist_items policy "Users can view
      // wishlist items based on privacy", with the caller as the viewer.
      // Only items that are bought or marked out of stock get a row;
      // purchased is false when unset, never null. An item's owner gets no
      // row about it, and an empty or null list gets none. SECURITY
      // DEFINER, pinned to requesting_user_id(). Executable by authenticated
      // alone. Raises no error of its own.
      visible_item_marks: {
        Args: {
          p_item_ids: string[]
        }
        Returns: {
          item_id: string
          purchased: boolean
          out_of_stock_marked_by: string | null
        }[]
      }
      // Requests sharing one anniversary with p_partner_id, at p_date
      // (Task 3, 20260912000003_anniversary_link_rpcs.sql). SECURITY
      // DEFINER, pinned to requesting_user_id() as the caller. Requires a
      // shared group with the partner and a calendar-usable date; upserts a
      // PENDING row canonically ordered by (least(caller, partner),
      // greatest(caller, partner)), refreshing an existing PENDING request
      // but refusing to touch an already-CONFIRMED one. Returns the link id.
      //
      // Live body: 20261014000000_anniversary_requests_never_stranded.sql,
      // which adds two refusals about the CALLER's own status. Neither
      // looks at the partner's, so a request to someone already linked
      // still succeeds -- refusing it would tell the caller that person's
      // relationship status.
      //
      // Error codes, verified against the migrations:
      //   28000 NOT AUTHENTICATED                          -- no Clerk JWT
      //   22023 you cannot share an anniversary with yourself
      //   22023 that person is not in any of your groups   -- same message
      //         whether the user does not exist or shares no group, so this
      //         is not a probe for which user ids exist
      //   22023 that is not a usable date
      //   22023 you already share an anniversary with someone; unlink first
      //         -- the caller is in a confirmed link
      //   22023 you already have a request waiting; cancel it first -- the
      //         caller has a pending request out to someone else (asking the
      //         SAME person again refreshes that row instead)
      //   22023 you already share an anniversary with that person -- a
      //         CONFIRMED link already exists for this pair. Unreachable for
      //         an authenticated caller since 20261014000000: the
      //         "unlink first" refusal above fires before it.
      //   23505 unique_violation on anniversary_links_one_outgoing -- the
      //         loser of a same-instant double request (20261014000001)
      request_anniversary_link: {
        Args: {
          p_partner_id: string
          p_date: string
        }
        Returns: string
      }
      // Confirms a PENDING anniversary link (Task 3,
      // 20260912000003_anniversary_link_rpcs.sql; live body
      // 20261014000000_anniversary_requests_never_stranded.sql). SECURITY
      // DEFINER. Flips anniversary_links.status to 'confirmed' and inserts
      // both participants into anniversary_link_members in the same
      // transaction -- the primary key there is what actually enforces "one
      // confirmed link per person, either side" for authenticated callers.
      // Then deletes every OTHER pending link involving either partner,
      // which each sender sees exactly as a decline.
      confirm_anniversary_link: {
        Args: {
          p_link_id: string
        }
        Returns: undefined
      }
      // Removes a PENDING anniversary link -- either the recipient
      // declining or the initiator cancelling their own request, both the
      // same operation and end state (Task 3 corrections,
      // 20260912000005_anniversary_link_rpc_corrections.sql). SECURITY
      // DEFINER. Returns false rather than raising when there was nothing
      // to decline. A CONFIRMED link is unlink_anniversary's job, not this
      // one's.
      decline_anniversary_link: {
        Args: {
          p_link_id: string
        }
        Returns: boolean
      }
      // Removes a CONFIRMED anniversary link, callable by either
      // participant (Task 3 corrections,
      // 20260912000005_anniversary_link_rpc_corrections.sql -- live body).
      // SECURITY DEFINER. The shared occasion row survives with its tags and
      // claims intact and simply stops being shared: this clears
      // partner_id, scoped to the SPECIFIC pair the link named
      // (celebrant_id = the link's canonical user_a AND partner_id = the
      // link's user_b), not just celebrant_id alone -- see the migration's
      // header for the cross-user data-corruption path that scoping closes.
      // Returns false rather than raising when there was nothing to unlink.
      unlink_anniversary: {
        Args: {
          p_link_id: string
        }
        Returns: boolean
      }
      // Sets who the group_date p_occasion_id is for
      // (20261127000000_dates_for_people.sql). Null p_user_ids makes it for
      // everyone (for_chosen_people false, no occasion_people row); a list
      // makes it for exactly those people, each once (for_chosen_people
      // true). Locks the date's row first. SECURITY DEFINER, pinned to
      // requesting_user_id(); the caller may choose when they may change the
      // date: its maker while a member of its group, or an admin of the
      // group. Executable by authenticated alone. Every refusal comes before
      // any write.
      //
      // Error codes, verified against the migration:
      //   28000 not authenticated                    -- no Clerk JWT
      //   42501 that date is not yours to change     -- not a group_date (or
      //         no such date), or the caller is neither its maker and a
      //         member nor an admin of its group; one message for all
      //   22023 choose who it is for                 -- an empty list
      //   22023 choose people who are in this group  -- a list naming
      //         anyone who is not a member of the date's group
      set_group_date_people: {
        Args: {
          p_occasion_id: string
          p_user_ids: string[] | null
        }
        Returns: undefined
      }
      // Adds a group_date to p_group_id as the caller, and its people in the
      // same call (20261127000000_dates_for_people.sql): created_by is
      // requesting_user_id(), so the insert policy on occasions decides;
      // for_chosen_people is set when p_user_ids is given, and then
      // set_group_date_people() writes them. Null p_user_ids: a date for
      // everyone. A refusal of the people undoes the insert. Returns the new
      // date's id. SECURITY INVOKER. Executable by authenticated alone.
      //
      // Error codes: 42501 from the insert policy (the caller is not a
      // member of the group), and set_group_date_people()'s 22023s.
      add_group_date: {
        Args: {
          p_group_id: string
          p_name: string
          p_occasion_date: string
          p_user_ids: string[] | null
        }
        Returns: string
      }
      // Changes the name and day of the group_date p_occasion_id as the
      // caller, and, when p_set_people is true, who it is for, in the same
      // call (20261127000000_dates_for_people.sql). The update policy on
      // occasions decides: when no row changed (no such date, or not the
      // caller's to change) it returns null and does nothing more. With
      // p_set_people false, who the date is for stays as it was. A refusal
      // of the people undoes the change of name and day. Returns the date's
      // group_id. SECURITY INVOKER. Executable by authenticated alone.
      //
      // Error codes: set_group_date_people()'s 22023s.
      save_group_date: {
        Args: {
          p_occasion_id: string
          p_name: string
          p_occasion_date: string
          p_set_people: boolean
          p_user_ids: string[] | null
        }
        Returns: string | null
      }
    }
    Enums: {
      group_type: "family" | "friends" | "work" | "custom"
      member_role: "owner" | "admin" | "member"
      privacy_level: "private" | "group" | "friends" | "family" | "public"
      gift_status: "planned" | "ordered" | "arrived" | "wrapped" | "given"
      occasion_kind: "birthday" | "anniversary" | "group_date"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  PublicTableNameOrOptions extends
    | keyof (PublicSchema["Tables"] & PublicSchema["Views"])
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof (Database[PublicTableNameOrOptions["schema"]]["Tables"] &
        Database[PublicTableNameOrOptions["schema"]]["Views"])
    : never = never
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? (Database[PublicTableNameOrOptions["schema"]]["Tables"] &
      Database[PublicTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : PublicTableNameOrOptions extends keyof (PublicSchema["Tables"] &
      PublicSchema["Views"])
  ? (PublicSchema["Tables"] &
      PublicSchema["Views"])[PublicTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  PublicTableNameOrOptions extends
    | keyof PublicSchema["Tables"]
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : PublicTableNameOrOptions extends keyof PublicSchema["Tables"]
  ? PublicSchema["Tables"][PublicTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  PublicTableNameOrOptions extends
    | keyof PublicSchema["Tables"]
    | { schema: keyof Database },
  TableName extends PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : PublicTableNameOrOptions extends keyof PublicSchema["Tables"]
  ? PublicSchema["Tables"][PublicTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  PublicEnumNameOrOptions extends
    | keyof PublicSchema["Enums"]
    | { schema: keyof Database },
  EnumName extends PublicEnumNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = PublicEnumNameOrOptions extends { schema: keyof Database }
  ? Database[PublicEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : PublicEnumNameOrOptions extends keyof PublicSchema["Enums"]
  ? PublicSchema["Enums"][PublicEnumNameOrOptions]
  : never
