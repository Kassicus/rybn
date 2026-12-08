# Rybn - Tied Together

Gift giving, beautifully wrapped. A full-stack gift coordination app built with Next.js, Clerk, Supabase, and Monday.com's Vibe design system.

**Domain**: rybn.app

## What's built

- Next.js 16 with TypeScript and the App Router
- Clerk authentication (email/password and Google), with route protection in
  `proxy.ts` and lazy profile provisioning on first authenticated request
- Supabase for data and private image storage, with row-level security doing
  the real access control (see `supabase/tests/rls/`). A person's own email
  and email preferences are read through `own_contact()`. The marks on an item
  are read through `visible_item_marks()`, which answers only for items the
  caller can see and does not own.
- Groups and invitations, with family/friends/work/custom types
- Profiles with per-field visibility -- sizes, preferences, vehicles, personal
  details and important dates, each restrictable by group or group type
- Wishlists, including auto-fill from a pasted product URL
- Group gifts with their own chat, hidden from the recipient
- Gift exchanges (secret-santa style draws)
- A gift tracker for what you have already bought
- Transactional email via Resend, and date reminders on a cron

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- Supabase account (for the database and realtime)
- Clerk account (for authentication)
- Resend account (for email)

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```

4. Run the development server:
   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000)

## Production configuration

Production runs on a Clerk **production** instance. Development and preview run
on the development instance. Vercel holds two entries per key, scoped so they
do not overlap:

| Variable | Production | Preview + Development |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_...` | `pk_test_...` |
| `CLERK_SECRET_KEY` | `sk_live_...` | `sk_test_...` |

Clerk's production instance is configured for the domain `rybn.app`, serving
its Frontend API from `clerk.rybn.app` and the account portal from
`accounts.rybn.app`. DNS for those lives at Namecheap, not Vercel.

Three things here are not obvious and each one cost real time:

**Supabase trusts exactly one Clerk issuer, and it is set in the dashboard.**
Authentication -> Sign In / Providers -> Third Party Auth. The
`[auth.third_party.clerk]` block in `supabase/config.toml` looks like it
controls this. It does not -- the CLI neither diffs nor pushes third-party
auth, so `config push` will report "nothing to push" while the two disagree.
Keep the file in step with the dashboard as documentation, and change the
dashboard when you mean it.

**Getting that wrong fails silently.** Every RLS policy is `TO authenticated`,
so a token from an untrusted issuer matches no policy and returns zero rows
with no error. The symptom is a user who signs in perfectly and lands on an
empty dashboard. Nothing logs a cause. Writes fail the same way, rejected as
"not found" rather than "forbidden".

**The app must be served from the apex.** Clerk scopes its session cookie to
the domain configured above. `rybn.app` is the primary domain in Vercel and
`www.rybn.app` redirects to it. Reverse that and sessions stop reaching the
app: sign-in appears to succeed, then `/dashboard` bounces to `/login`, which
renders blank because Clerk's `<SignIn/>` shows nothing to an already
signed-in user.

### Where the server code runs

`vercel.json` sets `"regions": ["pdx1"]`, so every page render, server action
and API route runs in Vercel's Portland region, which is AWS `us-west-2`, where
the Supabase project is. Vercel's default is `iad1` (Washington, DC). From
there, in the week to 2026-12-07, none of 21,752 calls to Supabase finished in
under 78 ms, and a request that made 18 to 28 of them, mostly one after another
(the app's home, a person's wishlist, a group), took 2 to 3 seconds on the
server at the median. The line overrides the Function Region in the Vercel
project's settings. If the Supabase project ever moves, this line moves with
it.

### Checks

```bash
npm run type-check   # tsc --noEmit
npm test             # Vitest unit tests
npm run test:rls     # RLS policy suite, runs against the linked project
npm run lint         # ESLint (flat config; `next lint` was removed in Next 16)
npm run build
```

## Mobile API

The native iPhone app talks to the site only through `app/api/mobile/v1/`. Every route there is built with `mobileRoute` from `lib/mobile/route-live.ts`, except `DELETE /me`, which is built with `mobileRouteWithoutProfile` from `lib/mobile/route-no-profile.ts` and makes no profile.

- Build every route with `mobileRoute`, so the build gate, sign-in check, parsing and error shape come for free. The one exception is `DELETE /me`: `mobileRouteWithoutProfile` gives it the same, but knows the caller from the token alone and never makes a profile.
- The API is bearer-only. A browser cookie is never accepted, so every request needs an `Authorization: Bearer` header.
- Never take a user id from the request. Use the `userId` the wrapper gives the handler.
- Choose the `user_profiles` columns you select deliberately, because row-level security lets a caller read their group-mates' rows.

`/api/mobile` is deliberately absent from `proxy.ts`'s protected list: the app needs a 401, not a redirect to the sign-in page.

| Route | Answers |
| --- | --- |
| `GET /me` | The signed-in person's profile. |
| `GET /profile` | `{ profile }`: `username`, `displayName`, `bio`, `avatarUrl`, `limits`, `sections` (every field the website knows, each with what the caller saved in it, `value` null where empty), `visibleTo` and `mixed`. A field's `max` and the `limits` count UTF-16 code units of the trimmed text, as JavaScript counts a string's length, not characters as a person sees them. |
| `PUT /profile` | `{ profile }`, read again after the save; body `{ username, displayName, bio, fields }`. 422 with the plain sentence for a JSON body of another shape, the website form's sentence for anything the form refuses, and `Username is already taken`; a body that is not JSON answers `body: must be JSON`, as on every route. A control character answers `That has characters Rybn can't save. Try typing it again.`; the bio, `hobbies`, `interests` and `dislikes` may hold a tab, a line feed and a carriage return. |
| `PUT /profile/visibility` | `{ visibleTo }`; body `{ visibleTo }`, any of `family`, `friends`, `work` and `custom`, none for only the caller. 422 `Choose which kinds of group can see your details.` for any other JSON body; a body that is not JSON answers `body: must be JSON`, as on every route. |
| `GET /wishlist` | `{ items }`, the caller's own wishlist. |
| `POST /wishlist` | `{ item }`, the new item (200). |
| `PUT /wishlist/{id}` | `{ item }`, the replaced item; 404 when it is not the caller's. |
| `DELETE /wishlist/{id}` | 204, also when the item is already gone or not the caller's. |
| `GET /wishlist/occasions` | `{ occasions }`, what the caller may tag one of their own items for now, soonest first: their own birthday and anniversary (titled `Your birthday` and `Your anniversary`) and their groups' dates that are for everyone or for them. |
| `POST /wishlist/images` | `{ imagePath, imageUrl }` for a JPEG or PNG sent as raw bytes. |
| `GET /groups` | `{ groups }`, the groups the caller belongs to, each with a `memberCount`. |
| `POST /groups` | `{ group }` with `memberCount`; body `{ name, description, type }` (`description` may be null or left out). The name and the description are tidied first: made one line, characters that cannot be seen made spaces, then trimmed. Then the name is 1 to 50 and the description at most 200 UTF-16 code units of the tidied text, as JavaScript counts a string's length, not characters as a person sees them; type is one of the four (`lib/schemas/groups.ts`). 422 with the plain sentence for a JSON body of another shape, and the website's sentence for a name, description or type it refuses; a body that is not JSON answers `body: must be JSON`, as on every route. |
| `POST /groups/join` | `{ group }`; body `{ code }`, tidied as the website's form tidies it. 422 with the website's sentence for a bad code (one longer than 64 characters included), a second join, or an account still being set up. |
| `GET /home` | `{ occasions }`, a year ahead, not the caller's own birthday, each with the people to shop for and the caller's gift count for each. A group's date carries `for`: `null` when it is for everyone, else `{ people, includesYou }`, the ids of its chosen people still in the group and whether the caller is one. A date for chosen people lists only them to shop for, never the caller, and is left out when it is for the caller and nobody else still in the group. |
| `GET /groups/{id}` | `{ group, members, occasions }`, with `group.description`, `group.role` (the caller's) and each member's `role` (`owner`, `admin` or `member`); each occasion's `change` is `{ id }` for a group date the caller may change (its maker, or an owner or admin), else null; 404 when the caller is not in it. A group's date carries `for` as on `GET /home`, and is always listed: for the caller alone it has nobody to shop for. |
| `DELETE /groups/{id}` | 204; 422 for anyone but the owner; 404 when the caller is not in it. |
| `GET /groups/{id}/invite` | `{ code }`, to members only; 404 when the caller is not in it. |
| `POST /groups/{id}/invitations` | `{ sent, resent, message }`; body `{ email }`. 404 when the caller is not in it; 422 with the website's sentence for a bad address (one longer than 254 characters once trimmed included), the hourly limit, someone already in the group, or an address another member invited that has not accepted (`Someone in this group has already invited this address.`). |
| `DELETE /groups/{id}/membership` | 204; 422 for the owner; 404 when the caller is not in it. |
| `POST /groups/{id}/dates` | `{ occasion }`, the new date, shaped as the `occasion` inside each entry of `GET /groups/{id}`; body `{ name, date }` and an optional `for`: left out or `null` for everyone, or a list of 1 to 500 ids of people in the group (a repeated id counts once, and the caller may be one). 404 when the caller is not in the group; 422 with the website's sentence for a name or a date it refuses, `Choose who it's for.` for an empty list or a `for` that is not a list of text, and `Choose people who are in this group.` for more than 500 ids or one who is not in the group. |
| `PUT /groups/{id}/dates/{dateId}` | `{ occasion }`; body `{ name, date }` and an optional `for`, read as for `POST`, except that left out leaves who the date is for as it was and `null` makes it for everyone. 404 for a date that is not there, not in that group, or not the caller's to change; 422 as for `POST`. |
| `DELETE /groups/{id}/dates/{dateId}` | 204; 404 for a date that is not there, not in that group, or not the caller's to change. It also removes every item's tag for that date, and claims and gifts filed under it are left with no occasion, as the website's delete does. |
| `GET /people/{id}/wishlist?occasion=<key>` | `{ person, occasion, occasions, gifts, items }`; the caller's own list answers items alone. `occasions` offers their birthday and anniversary and the dates of the groups they share with the caller that are for everyone or for them. |
| `GET /people/{id}/profile` | `{ person, bio, sections, sharedGroups }`: only the fields the caller may see that hold something (a section with none is left out), and the groups the two share. 404 with no group in common, as for someone who is not there. The caller's own id answers 404 too: their own profile is `GET /profile`. |
| `POST /wishlist/{id}/claim` | `{ gift }`, body `{ occasion }` (a key or null). A second POST by the person who already holds the item answers their gift again (it does not claim twice). |
| `DELETE /wishlist/{id}/claim` | 204; 422 once the item is bought or its gift is past Claimed. |
| `GET /gifts?season=<year>` | `{ season, seasons, counts, totals, groups, choices }`. `totals` is `{ spent, planned, gifts, people, finished }` for the season shown, over the gifts `counts` counts: `spent` is the prices of gifts at Ordered, Arrived, Wrapped and Given, `planned` at Claimed and Planned (a gift with no price adds 0), `gifts` is how many, `people` how many headings, and `finished` how many are at Wrapped or Given. Each heading in `groups` has `key` (`person:<id>` or `recipient:<id>`), `spent` and `notes` (a string, or null when there are none). |
| `GET /gifts/{id}` | `{ gift, occasions }`. For a person, `occasions` offers their birthday and anniversary and the dates of the groups they share with the caller that are for everyone or for them; for a gift to a typed name, every date of the caller's groups. A gift or claim already filed under a date keeps it when the date's people change. |
| `POST /gifts` and `PUT /gifts/{id}` | `{ gift }`. `PUT` replaces the whole gift, as the wishlist's does, so the app sends back every field it was given. Saving a different occasion on a gift from a list moves its claim to that occasion too. |
| `POST /gifts/{id}/step` | Body `{ direction, from }`: `{ gift }`. `from` is the stage the app is showing; the gift moves only if it is still at that stage, and otherwise the answer is the gift as it is, so a retry or a second tap never moves it twice. Stepping a gift from a list from Claimed to Ordered marks the item bought on its owner's list, and stepping it back un-marks it. |
| `DELETE /gifts/{id}` | 204; 422 while its claim is held, except as below for an item that can no longer be seen. |
| `POST /gifts/images` | As `/wishlist/images`, in `gift-photos`. |
| `PUT /gifts/notes` | 204; body `{ key, notes, name }`. A `recipient:` key saves the caller's typed row's name (required) and notes; a `person:` key saves notes on the caller's row tied to that person, making the row when there is none, and refuses a `name` (422). The name is saved trimmed. A control character in the name once trimmed, or in the notes (which may hold a tab, a line feed and a carriage return), answers 422 `That has characters Rybn can't save. Try typing it again.`, as on `POST /gifts`. The website's rules (`recipientSchema`: name 1 to 100, notes up to 500) answer 422 with its sentences, and so does `You already have a recipient with this name`. A key that names no heading, a row that is not the caller's, the caller's own id, and a person the caller neither shares a group with nor has a row for answer 404. `""` clears the notes. |
| `DELETE /me` | 204: deletes the caller's account, in this order: their pictures, the account in the database (`delete_account()`), an email telling them so (only when their profile had an address; a failed email does not fail the deletion), the sign-in account, then `delete_account()` once more, so that nothing made for them while the deletion ran stays (a failure of this last step is logged and does not fail the deletion). A second call after a failure finishes what is left. 500 on a failure. Built with `mobileRouteWithoutProfile` (`lib/mobile/route-no-profile.ts`): the same checks, but the caller is known from the token alone, so it never makes a profile. |
| `POST /wishlist/{id}/out-of-stock` and `DELETE /wishlist/{id}/out-of-stock` | 204: mark and clear the mark, as the website's buttons do. 404 `That isn't there any more.` for the caller's own item, one they cannot see, one that is gone, or an id that is not a UUID. No answer says who marked it. |
| `POST /profile/picture` | 200 `{ avatarUrl }` for a JPEG or PNG sent as raw bytes, as `/wishlist/images` (its checks and sentences, 422 before anything changes); set on the sign-in account first, then written to `avatar_url`. |
| `DELETE /profile/picture` | 204, removed from the sign-in account first, then `avatar_url` cleared. A failure of either step answers 500, and sending again puts it right. |
| `POST /invitations/accept` | 200 `{ group }`, as `POST /groups/join`; body `{ token }`, 64 characters of `0-9a-f`, or 422 `This invitation is invalid or has expired` before the website's action is called. The action's two sentences answer 422: `This invitation is invalid or has expired` and `Your account is still being set up. Please try again.` |
| `GET /group-gifts` | `{ groupGifts }`, the group gifts the caller is in, newest joined first, each with `id`, `name`, `description`, `groupName` (null when the caller is not in the gift's group), `recipients` (the people it is for, empty for someone not on Rybn), `targetAmount`, `pledged`, `memberCount`, `myPledge`, `myPaid`, `isMaker` and `active`. A gift the caller is named on is never listed. |
| `GET /group-gifts/choices` | `{ groups, people }`: the caller's groups (`id`, `name`, by name) and everyone who shares a group with the caller, each `{ person, groupIds }` with only the caller's groups in `groupIds`. |
| `POST /group-gifts` | `{ groupGift }`; body `{ groupId, recipientIds, name, description, targetAmount }`. `recipientIds` is a list of at most 20 people who share a group with the caller (`[]` for someone not on Rybn). 422 with the website's sentence for a name, description or target it refuses, `Choose who this gift is for.` for a missing list, `Choose people you share a group with.` for a name who shares no group with the caller or is the caller, `A gift can be for up to 20 people.`, and `You must be a member of this group to create a group gift`. |
| `GET /group-gifts/{id}` | `{ groupGift }`: the summary's fields, then `members` (the maker first), `chat` (`count` and the `latest` message's sender and whole text), `canAddPeople` and `canDelete` (each true only for the maker). 404 `That isn't there any more.` |
| `DELETE /group-gifts/{id}` | 204 for its maker; 422 `Only the creator can delete this group gift` for any other member; 404 as for `GET`. |
| `PUT /group-gifts/{id}/pledge` | `{ groupGift }`; body `{ amount, paid }`, `amount` a number from 0 to 1,000,000. 422 `Enter an amount from 0 to 1,000,000.` for any other; 404 as for `GET`. |
| `GET /group-gifts/{id}/people` | `{ people }`, who its maker can add: people the caller shares a group with who are not in the gift and are not named on it. 422 `Only the person who made this group gift can add people.` for another member; 404 as for `GET`. |
| `POST /group-gifts/{id}/people` | `{ groupGift }`; body `{ ids }`, 1 to 50. If any id is not one `GET …/people` would answer, 422 `One of those people can't be added to this gift.` and nobody is added, whichever way it failed. 422 `Only the person who made this group gift can add people.` for another member; 404 as for `GET`. |
| `GET /group-gifts/{id}/messages` | `{ messages, hasEarlier }`, oldest first. With no query: the newest 50. `?before=<message id>`: the 50 just before it. `?after=<message id>`: every message after it, up to 200, with `hasEarlier` false. A `before` or `after` that names no message of this gift is answered as if there were no query. Both given, or one that is not a UUID, answers 422 `That request wasn't valid.`; 404 as for `GET /group-gifts/{id}`. |
| `POST /group-gifts/{id}/messages` | `{ message }`; body `{ text }`, trimmed, 1 to 5000 UTF-16 code units. 422 `Write a message first.`, `Keep the message to 5000 characters or fewer.`, or `That has characters Rybn can't save. Try typing it again.`; 404 as for `GET`. |

- Requests are checked at the door (`lib/mobile/wishlist.ts`). A rule the person broke answers 422 with a sentence for them. An action's database error is logged and answered with the standard 500, never passed on.
- Items are built field by field (`mobileItem`). Never send a row: a row carries the owner's id and the website's four mark fields (`purchased` and the stock marks, unmarked on the caller's own items and read through `visible_item_marks()` on anyone else's), and the owner must never learn an item was bought.
- Pictures are JPEG or PNG, at most 4 MB. They are stored in the caller's own folder with the caller's own client. An upload route's path must not end in an image extension, because `proxy.ts` skips those paths and `auth()` would then fail.

- A request whose path ends in an image extension (for example `/api/mobile/v1/wishlist/x.png`) is skipped by `proxy.ts`, so it answers 500 instead of 401. It exposes nothing, but it writes an error to the log. The fix belongs in the proxy's matcher.
- `PUT` replaces the whole item, privacy included. The app must send back every field it was given.
- An item carries `occasions`: every occasion it is tagged for, soonest first, including one whose date has passed (a tag whose date the caller can no longer see, such as one of a group they left, is not listed). `POST` and `PUT` take an optional `occasions`, a list of at most 200 keys, of which at most 20 may be new to the item; the tags it already has are not counted. Sent, the item ends up tagged for exactly those, plus any tag it does not list, which a save never removes; the owner can remove it on the website. A key it is already tagged for is kept, even once its date has passed, and any other must be one of `GET /wishlist/occasions`, or the answer is 422 before anything is written. Tags are written with the website's own actions after the item; one that cannot be written then is logged, and the answer's `occasions` says what stands.
- A body without `occasions`, or with `occasions: null`, leaves the item's tags exactly as they are. Builds of the app that do not send it must never clear tags set on the website.
- `GET /wishlist` and `PUT` answer 500 when their items' tags cannot be read, and `GET /wishlist`, `PUT` and `POST` answer 500 when the dates cannot be read but are needed, which is only when an item carries a tag, a `PUT` body has `occasions`, or a `POST` body's `occasions` is not empty; a save that answers 500 writes nothing.
- An item can come back with `imageUrl` null and `imagePath` set, when the picture's address could not be signed. Keep sending `imagePath` back on an edit.
- A body larger than Vercel's own limit (about 4.5 MB) is refused by Vercel with its own error, before the route's size sentence.
- An item carries `details`: an array of `{ kind, label, value }`, empty when there are none, directly after `description`. Answers for the caller's own item, for another person's item and for a gift each carry it. A gift's are read from its linked item as it is now, and are empty when the caller cannot see that item. `POST /wishlist` and `PUT /wishlist/{id}` take an optional `details`; a list the rules refuse (`lib/wishlist/details.ts`, the same ones the website's forms use) answers 422 with its sentence, before anything is written. Before it is checked, a detail's text and a label of the person's own are trimmed, and every run of carriage returns, line feeds, tabs, U+0085, U+2028 and U+2029 becomes one space; an entry with no text is dropped; a named kind's `label` is ignored; text that is not well-formed Unicode is refused with `That has characters Rybn can't save. Try typing it again.`
- A `PUT` body without `details`, or with `details: null`, leaves the stored details exactly as they are. Builds of the app that do not send it must never clear details set on the website.

- Every route that shows gifts first runs the reconciling step (`lib/mobile/reconcile.ts`). It files the caller's claims, made in the app or on the site, as gifts: under the claim's occasion, and at Ordered if the item is already bought. A gift the person had already added by hand is linked instead of duplicated only when it is not archived and not yet given, has exactly the item's name, is not filed under someone else, and either has exactly the item's link or, when neither has a link, is filed under the item's owner. It moves a gift at Claimed to Ordered when its item was marked bought while its claim is held, and brings a gift's occasion into step with its claim's. It is safe to repeat and touches only the caller's own gifts. A claim whose data cannot be filed is logged and skipped so the rest still load, and the two unique indexes are its backstop when two screens run it at once.
- An occasion is sent with a `key`: `group_date:<id>`, or `birthday|anniversary:<person id>:<year>`, so it names a birthday before it has a row. The app sends the key back to claim or file a gift; the server checks that it is one of the occasions involving that person, and makes the row then.
- Claims are made with the database's own `claim_wishlist_item`, never `claimItem`, so a claim can be for a group date and its occasion comes from the item's owner. A gift's status is sent as `claimed` for `planned` on a gift from a list.
- A gift from a list whose item the caller can no longer see (the owner hid it from them, or they left the group, but did not delete it) is never stepped between Claimed and Ordered, because the item cannot be marked; past Claimed it can be deleted while its claim is held, and the claim stays as the record that the item was bought.
- A gift's `seasonYear` is the year of its occasion, else its stored season, which for a gift from a list whose claim has no occasion is the year the claim was made (when it is filed, claimed again or moved to No occasion), and for a hand-added gift with no occasion, the year it was added.
- Owner-blindness: Home, groups and a person's list never read claims on the caller's own items; the caller's own list answers with no claim state. Marks are read only through `visible_item_marks()`, which answers nothing about an item the caller owns, and the caller's own list asks nothing about its marks. Never send `claimedBy`, `out_of_stock_marked_by` or an email.
- A group's invite code lets anyone holding it join. It is answered by `GET /groups/{id}/invite` to the group's members, and is never part of a list or a page.
- An invitation's group name is read on the server, never taken from the request; the answer never holds the invitation's token.
- A group date: name tidied as a group's name is (made one line, characters that cannot be seen made spaces, then trimmed), then 1 to 200 UTF-16 code units of the tidied text, as JavaScript counts a string's length; date `YYYY-MM-DD` and a real day. A date that is not there, or not the caller's to change, answers 404. Who may change or delete one is the database's rule (its maker, or an owner or admin of the group, while still in it); the routes ask the website's actions and never rely on the page's `change`, which follows the same rule.
- The migration `20261111000000_shopping_links.sql` must be applied before these routes are merged (`npx supabase db push`).
- The profile form is described by the website (`lib/profile/fields.ts`): every field it knows, in order, with its label, its kind (`text` or `date`) and the most it takes, counted in UTF-16 code units of the trimmed text (what JavaScript's `length` counts; an emoji can be two or more). A field added there needs no new build of the app.
- `PUT /profile` sets every field named in `fields` and clears one sent as null or empty; a field not named is left alone, so the app sends only what the person changed. The username, display name and bio are always sent. The rules are the website form's (`profileEditSchema`), checked at the door and again by `updateProfile`.
- `visibleTo` is the person's stored choice (`profile_visibility`): none means only them, and a person who never chose has all four. `mixed` says some field has another setting. Only `PUT /profile/visibility` changes who sees a field: it stores the choice and writes it onto every field, as the Settings page does.
- Another person's profile is built field by field from what row-level security returns, with named columns: never a row, never an email.
- The migration `20261112000000_profile_visibility.sql` is applied (`npx supabase db push`) just before this code is merged, because the Settings page, the profile save and these routes all read it. Applying it, running `npm run test:rls`, merging and deploying are done in one sitting.
- The migration `20261112000001_profile_fields_take_the_stored_choice.sql` (a new profile field takes its owner's stored choice, whoever writes it) is applied only once the code that saves a choice with `set_profile_visibility` is live on rybn.app, and before the pull request that adds it is merged (`npx supabase db push`). That code writes a choice onto existing fields with an update; the code before it upserted every field, and this trigger would rewrite what such an upsert sends. So once it is applied, no copy of the site older than that code (a rollback, an old preview, a local server on an old branch) may run against this database until the trigger is taken off: `drop trigger if exists profile_field_takes_stored_choice on public.profile_info;`
- Adding a value to an enumerated field (a priority, a privacy kind, a gift's step) is a breaking change for v1, because the app decodes strictly.
- An invitation's token is checked at the door and never logged or answered, not even in a fault's text.
- `/.well-known/apple-app-site-association` (`app/.well-known/apple-app-site-association/route.ts`) names the app and the one path `/accept-invite`, as JSON, to anyone; `tsconfig.json` names its folder, since TypeScript's `**` skips folders starting with a dot.
- The migration `20261114000000_delete_account.sql` is applied (`npx supabase db push`) before this code is merged; the site before this code never calls the function. It loosens three foreign keys (an invitation goes with the person who sent it; a group gift for someone who has gone, and a gift exchange match to them, are left for no one), adds `delete_account()`, which a signed-in person can run only for themselves, and drops the policy that let a signed-in person delete their own `user_profiles` row directly, so a profile row is deleted only through `delete_account()`. Called again when nothing of the caller's is left, the function changes nothing, which is what lets `DELETE /me` call it once more at its end. If five new invite codes in a row are already in use, the whole deletion is undone and can be tried again. In order, the function does this:
  - It takes every group the caller is a member of, made, or made a group gift or a gift exchange in, and locks each one until it is done, so a join or another member's deletion waits. A group's heir is its first member other than the caller by role (owner, admin, member), then the longest standing: its owner, whenever it has one besides the caller. A group with no heir is deleted, with its dates, invitations, group gifts and exchanges. In a group with an heir:
    - where the caller was its owner, the heir becomes its owner;
    - where the caller was a member, the group gets a new invite code, as leaving a group does; a group the caller made, or made something in, but is not a member of keeps its code;
    - the heir is recorded as the maker of the group, where the caller made it, and of each gift exchange the caller made in it;
    - each group gift the caller made goes to its longest-standing contributor who is neither the caller nor the person it is for, and a gift with no such contributor is deleted, with its contributions and messages.
  - Each gift exchange the caller is in, or is someone's match in, that has not been held yet (its date is later than now, or it has none) has every match cleared, so it can be drawn again. One already held keeps its matches, except a match to the caller, which is cleared.
  - The caller's profile row is deleted, and the rest of their rows go by cascade: their claims are released, and an item they bought for someone stays bought.
- The migration `20261115000000_own_contact_and_item_marks.sql` is applied (`npx supabase db push`) before this code is merged; it adds two functions that the site before this code never calls, and this code reads a person's own email and email preferences, and every mark on an item, through them.
- The migration `20261115000001_private_columns.sql` (the columns a signed-in person's client can select on `user_profiles` and `wishlist_items`, and when an item's `updated_at` moves) is applied only once the code that reads through `own_contact()` and `visible_item_marks()` is live on rybn.app, and before the pull request that adds it is merged (`npx supabase db push`). From then on a signed-in person's client can select only the columns the migration grants on those two tables (every column of `user_profiles` but `email` and `email_preferences`, and every column of `wishlist_items` but the four marks), and a read of any other column of them, or of a whole row, is refused. So once it is applied, no copy of the site older than that code (a rollback, an old preview, a local server on an old branch) may run against this database until select is granted on the tables again: `grant select on public.user_profiles to authenticated; grant select on public.wishlist_items to authenticated;`
- A group gift names who it is for in `group_gift_recipients`. Every group-gift route goes through the website's actions, which answer `Group gift not found` to someone not in the gift, someone it is for, and for a gift that is gone; the routes answer all three as the same 404.
- A gift's `description` and a message may hold a tab, a line feed and a carriage return; any other control character answers `That has characters Rybn can't save. Try typing it again.` A gift's name is tidied (one line, characters that cannot be seen made spaces) and needs no such check.
- A message's `sentAt` is to the whole second (`utcSeconds`); the app's decoder refuses a fraction.
- The migration `20261120000000_group_gift_recipients.sql` is applied (`npx supabase db push`) before this code is merged. The site before this code never writes the new table, so nothing it does is refused. It adds the table (no role the website runs as can read it except the service role, which holds select, insert, update and delete and no truncate), three triggers that keep the people a gift is for out of it, and a membership test that answers no for them. `supabase/tests/rls/25_delete_account.sql` counts 28 foreign keys to `user_profiles`, the new table's being one.
- The migration `20261124000000_message_times.sql` is applied with it, before this code is merged (`npx supabase db push` from this branch lists both files). A message's time (`messages.created_at`) is the database's own: the moment its row is written, whatever the writer sends, and never changed after, for every role that writes messages; every message has one. It refuses no write, and the site never sends a message's time, so nothing the site does changes. `supabase/tests/rls/29_message_times.sql` runs both rules on real writes, and reads the column, the trigger, its grants and its function's body from the catalog.
- The migration `20261124000001_item_details.sql` is applied (`npx supabase db push`) before this code is merged, because every read of a wishlist item asks for the new column. It adds `wishlist_items.details` (a jsonb list, not null, default the empty list), the check constraint `valid_item_details` and its function `valid_item_details(jsonb)` (at most 10 entries; a kind of size, color, style, version, brand or other; a value of 1 to 100 characters; a label of 1 to 30 characters on an `other` entry and none on any other; each named kind once and `other` at most 5 times), `select (details)` for `authenticated`, and `details` among the columns that move an item's `updated_at`, by recreating its trigger. `supabase/tests/rls/27_private_columns.sql` expects the thirteenth selectable column and the changed trigger, and `supabase/tests/rls/30_item_details.sql` is new.
- Seven fixture files changed with it: `wishlist.json`, `wishlist-item.json`, `wishlist-item-unsigned.json`, `wishlist-item-request.json`, `person-wishlist.json` (its `items` and its `gifts`), `gift.json` and `gifts.json`.
- The migration `20261127000000_dates_for_people.sql` is applied from a checkout of this branch (`npx supabase db push` lists exactly this one file), and `npm run test:rls` run there, before this code is merged, because every read of upcoming occasions that holds a group date reads the new column and table, and the website's date dialogs and the date routes add and save a date through the new functions. The site before this code never writes the column or the table, so every date stays for everyone, the column's default. It adds `occasions.for_chosen_people` (boolean, not null, default false; true only on a `group_date`, by the check constraint `occasions_chosen_people_group_date`), the unique key `occasions_id_group_key` on `(id, group_id)`, and the table `occasion_people`: one row for each chosen person of a date, tied by its foreign keys to the date and its group and to the person's membership of that group, each on delete cascade, so a row goes with its date and with that membership. A member of the date's group reads its rows; `authenticated` holds select only, and `service_role` select, insert and delete. `set_group_date_people`, `add_group_date` and `save_group_date` write a date and its people in one call, and only `authenticated` may execute them. The table has no foreign key to `user_profiles`, so `supabase/tests/rls/25_delete_account.sql` is unchanged; `supabase/tests/rls/31_dates_for_people.sql` is new.

`lib/mobile/fixtures/*.json` are the contract, including `wishlist.json`, `wishlist-item.json`, `wishlist-occasions.json`, `groups.json`, `wishlist-item-request.json`, `home.json`, `group-list.json`, `group.json`, `person-wishlist.json`, `gift.json`, `gifts.json`, `claim-request.json`, `gift-request.json`, `step-request.json`, `group-request.json`, `group-created.json`, `join-request.json`, `invite.json`, `invitation-request.json`, `invitation.json`, `group-date-request.json`, `group-date-for-request.json`, `group-date.json`, `profile.json`, `profile-request.json`, `visibility-request.json`, `visibility.json`, `person-profile.json`, `gift-notes-request.json`, `profile-picture.json`, `invitation-accept-request.json`, `group-gifts.json`, `group-gift.json`, `group-gift-choices.json`, `group-gift-request.json`, `pledge-request.json`, `group-gift-people.json`, `add-people-request.json`, `group-gift-added.json`, `messages.json`, `message-request.json` and `message.json`. They are copied into `rybn-mobile/Packages/RybnKit/Tests/RybnKitTests/Fixtures/`, so change both together.

## Tech Stack

- **Next.js 16** - React framework with App Router
- **TypeScript** - Type safety
- **Clerk** - Authentication
- **Supabase** - Database and real-time
- **Resend** - Email notifications
- **Monday.com Vibe** - Design system and components
- **React Hook Form** - Form management
- **Zod** - Schema validation
- **TanStack Query** - Server state management
- **Lora + Quicksand** - display and body faces
- **Tailwind CSS** - Styling

## Project Structure

```
rybn/
├── app/                        # Next.js app router
│   ├── (auth)/                # Authentication pages
│   │   ├── login/[[...rest]]/ # Clerk <SignIn/> (catch-all: Clerk routes its
│   │   │                      #   own sub-steps under this path)
│   │   ├── register/[[...rest]]/ # Clerk <SignUp/> (catch-all, same reason)
│   │   └── accept-invite/     # Invitation acceptance (hash-routed <SignUp/>)
│   ├── (dashboard)/           # Signed-in pages (layout redirect + proxy.ts)
│   ├── (legal)/               # Public /privacy and /terms
│   └── api/                   # API routes
├── components/                # React components
│   └── vibe/                  # Vibe component wrappers
├── lib/                       # Utilities and clients
│   ├── auth/                 # requireAuth + profile provisioning
│   ├── actions/              # Server actions
│   ├── supabase/             # Supabase clients (Clerk-authenticated)
│   ├── resend/               # Email templates
│   └── hooks/                # Custom React hooks
├── hooks/                    # Client hooks (useSearch, useHydrated)
├── proxy.ts                  # clerkMiddleware + protected-route matcher
├── types/                    # TypeScript types
└── _planning/                # Project documentation
```

## What's next

A UI/UX overhaul is the current focus. The palette is Evergreen & Cranberry,
defined once in `app/globals.css` as CSS variables and consumed through
`tailwind.config.ts`; every colour pair in it is checked against WCAG rather
than chosen by eye.

**Light only, deliberately.** A dark theme was built and removed: the design
leans on a deep evergreen hero that works because it reads dark-on-cream, and
dark has no equivalent move -- the same block on a dark ground is just a slab.
Re-adding it later means a `.dark { }` block and a provider, but it needs a
dark *design* first, not a recolour of this one. The feature surface above is largely in
place; the interface is what needs work.

Known outstanding items:

- ~66 ESLint findings remain, mostly `@typescript-eslint/no-explicit-any`,
  plus five `<img>` tags that should become `next/image`
- `getPrivacyDescription()` in `lib/utils/privacy.ts` ignores per-group
  overrides, so the summary it renders can understate how restricted a field is

`_planning/` holds the original phase plan and the design and implementation
documents for the Clerk migration and link-metadata work.

## License

MIT
