# Decisions log

Ambiguous choices made while building, with the simplest option chosen. Change any of these freely.

## Phase 1

1. **Expo SDK 57 / RN 0.86 / React 19.2 / TypeScript 6.** Latest stable at the time of writing.
2. **Routes at `app/` (repo root)** as specified in the brief, not `src/app/` (expo-router supports both).
3. **Fonts are loaded at runtime with `Font.loadAsync`, not embedded via the expo-font config plugin.**
   Embedded fonts get platform-specific family names (file name on Android, PostScript name on iOS);
   runtime loading gives identical names on both and still works fully offline because the TTFs are
   bundled assets. Cost: ~10–30 ms at startup behind the splash screen.
4. **English uses the platform system font.** Both bundled Myanmar fonts include Latin glyphs, but the
   system font looks more native for English. Any string containing Burmese characters switches to
   the Myanmar font automatically.
5. **"Fallback" font = automatic + user choice.** RN has no per-glyph font fallback chain, so Padauk is
   used automatically if Noto fails to load, and Settings offers a "Burmese font" switch (some readers
   prefer Padauk's shapes).
6. **Line-height 1.8× for Burmese, 1.4× for Latin.** 1.6 (the brief's minimum) was visibly tight with
   Noto's tall stacked marks; 1.8 renders without clipping at 360 dp (see `docs/screenshots/phase1`).
7. **Syllable breaking happens at render time** (`AppText` → `breakBurmese`) instead of storing U+200B
   in locale files. The locale checker rejects ZWSP in `my.json` so stored text stays clean and
   searchable.
8. **App name lives in `src/config/brand.json`** (read by both `app.config.ts` and the i18n bundle).
   Store identifiers can be overridden from `.env` (see `.env.example`).
9. **"Tarot" stays in English in Burmese text** (owner decision). Burmese strings write the Latin word
   "Tarot" (e.g. "Tarot ကတ်") instead of a transliteration, and the app name is "Mingalar Tarot" in both
   languages (`src/config/brand.json`).
10. **Language "follow device" is the default** (`settings.language = null`). Picking a language on
    onboarding or in Settings pins it.
11. **Intl-free number/date formatting.** Hermes builds don't reliably include Burmese locale data,
    so month/weekday names and digit conversion are implemented directly.
12. **Icons are a small original SVG set** (`src/components/Icon.tsx`) instead of an icon-font package,
    keeping the bundle small and avoiding a network-installed font.
13. **React Native Testing Library is pinned to v13**, the version `expo-router/testing-library`
    supports (v14 made `render` async and breaks `renderRouter`).
14. **`react-native-web` is installed** only so the app can be exported to web and screenshotted in CI
    / cloud sandboxes without an emulator. Web is not a shipping target.
15. **Tab labels don't scale with system font size** (they sit in a fixed-height bar and would clip);
    every other text scales up to 2×.

## Phase 2 — card data, library

16. **Card data is a bundled JSON file, not SQLite.** `data/cards.json` is read-only reference
    content shipped inside the app bundle, so it already works offline and needs no migrations.
    SQLite is used for user data (journal, Phase 4).
17. **Card text is authored in batches** (`data/cards/01-major-a.json` … `12-pentacles-b.json`) and
    merged with the structural table in `src/data/deck.ts` by `npm run build:cards`.
    `npm run check:cards` (part of `npm run validate`) fails if `cards.json` is out of date.
18. **Burmese length limits are measured in syllables.** Burmese doesn't put spaces between words,
    so "60–90 words" can't be counted directly. The limits are 100–200 syllables for upright and
    reversed meanings, 40–90 for area readings and 10–60 for the daily advice. The ratio is about
    1.8 Burmese syllables per English word, measured on the first batch.
19. **Astrological associations follow the Golden Dawn attributions** (planets/signs for the Major
    Arcana, decans for pips 2–10, "Root of …" for Aces). Court cards use a common modern
    element-of-element scheme: Page = Earth, Knight = Air, Queen = Water, King = Fire.
20. **Burmese card names.** Pips are counted the natural way: "တုတ် နှစ်ချောင်း", "ခွက် နှစ်လုံး",
    "ဓား နှစ်လက်", "ဒင်္ဂါး နှစ်ပြား". Court titles follow the glossary. Two Major Arcana names avoid
    religious terms: The Devil is "မကောင်းဆိုးဝါး" (not မာရ်နတ်, a Buddhist concept), and the
    Hierophant and High Priestess use ပုရောဟိတ် (court priest) titles. The words "samsara" (သံသရာ)
    and "dhamma" (ဓမ္မ) are avoided in card text.
21. **Card back motifs**: lotus, kanok scrolls, crescent moon and stars. Pagodas are left out because
    they are sacred buildings. The brief listed them as an option, but it also asks not to mix tarot
    with Buddhist imagery, so the stricter reading wins.
22. **Typographic card faces until the scans are available.** The cloud sandbox used to build
    Phase 2 could not reach `upload.wikimedia.org` or `commons.wikimedia.org`. The image pipeline
    (`npm run images -- --download`) is ready. Until it runs, each card shows an original ivory face
    with its number, a suit glyph and its name. No other artwork is substituted.
23. **The Burmese review list for cards is per card** (`data/cards.review.json`), not per string. A
    reviewer approves a whole card at a time.
24. **Search** matches every typed word against names, keywords and suit labels in both languages,
    ignoring case and zero-width spaces. It combines with the suit filter (AND).
25. **The library count avoids plural forms** ("Showing 14 of 78"). Burmese has no plural
    categories, and i18next plural keys would break the identical-keys rule between the two files.

## Phase 3 — reading engine and reading UI

26. **Orientation is decided when the deck is shuffled.** `prepareDeck` shuffles all 78 cards
    (Fisher–Yates with `expo-crypto` bytes and rejection sampling, so no modulo bias) and flips a
    secure coin for each card. The user then picks from that deck, so a spread can never repeat a
    card.
27. **The fan shows the top 21 cards of the shuffled deck.** All 78 overlapping cards would be too
    thin to tap at 360 dp. Because the deck was shuffled securely, picking from the top 21 is just
    as random. "Choose for me" helps anyone who finds the fan hard to tap (screen reader users,
    large text, motor difficulties).
28. **The daily card is deterministic per device and date.** It uses a FNV-1a hash of
    `deviceSeed|YYYY-MM-DD` feeding mulberry32. The seed is a random UUID created on first use and
    stored only in settings. Turning reversals off keeps the same card but shows it upright.
29. **Topic readings.** Love, Career, Money and Health use each card's area reading. General and
    "Ask a question" use the main upright or reversed meaning.
30. **The summary is rule-based, not generated.** It notes "many/no Major Arcana", a dominant suit,
    "many reversed" or "all upright", then lists the key themes and gives the advice of the last
    position. Every sentence is a reviewed locale string, so nothing unvetted reaches the user.
31. **Crisis detection** uses a phrase list in `src/config/crisis.json` (en + my). Matching ignores
    case and zero-width spaces, and ignores spaces inside Burmese phrases. The reading is replaced
    by a caring message. Helpline details come only from `.env` (`CRISIS_HELPLINE_*`). With no
    helpline configured, the message points to trusted people and local emergency numbers without
    printing any number.
32. **Reduced motion** comes from `AccessibilityInfo` (`useReduceMotion`), which skips the shuffle and
    flip animations. Reanimated's own hook isn't in its Jest mock. Jest uses
    `react-native-worklets/jest/resolver.js` so Reanimated runs under test.
33. **i18n placeholders never use `{{count}}`.** i18next treats `count` as a plural selector, and the
    app passes numbers pre-formatted (possibly in Burmese digits). `check:i18n` enforces this.

## Phase 4 — journal, daily card, sharing, reminders

34. **Readings are saved automatically** once every card is turned over, then a toast offers to open
    the saved entry. The brief says every reading is saved, and saving automatically means a
    reading can't be lost by forgetting a button.
35. **SQLite schema** (`src/db/schema.ts`): `readings` holds the spread, topic, question, notes and
    `cards` (JSON `[{positionId, cardId, reversed}]`); `daily_draws` holds one row per date.
    Migrations are tracked in `PRAGMA user_version`. Only card ids are stored, so saved readings
    always show the current (reviewed) card text in the active language.
36. **Deleting a reading clears its question and notes and marks it with `deleted_at`.** The empty
    row lets Phase 6 sync propagate the delete (last write wins). "Delete my data" (Phase 5)
    removes rows completely.
37. **Card of the Day is drawn once per day.** The first reveal is written to `daily_draws`
    (`INSERT OR IGNORE`). Later opens show the same card even if the reversals setting changes
    during the day.
38. **Tests run the real SQL** through `sql.js` (pure JavaScript SQLite), which stands in for
    `expo-sqlite` in `jest.setup.ts`. The web preview uses an in-memory repository
    (`src/db/index.web.ts`), because expo-sqlite on web needs extra worker/WASM headers and web
    is not a target.
39. **Reminders are seven dated notifications, not one repeating trigger.** Each day gets its own
    text in the active language. The teaser names the element of that day's card ("Fire
    energy…") without naming the card. The queue is rebuilt on app start and whenever the
    language, time or toggle changes, so it always runs a week ahead. Tapping a reminder opens
    `/daily`. Time is set in 15-minute steps with two large buttons, which avoids adding a
    native date-picker dependency.
40. **Sharing shows a preview first.** A bottom sheet displays the image (app name, reading title,
    date, question, cards, positions and the disclaimer). `react-native-view-shot` captures that
    visible view and `expo-sharing` opens the system share sheet. On web, or where sharing isn't
    available, a toast explains it.
41. **UUIDs come from `expo-crypto` random bytes** (`src/utils/id.ts`), because `randomUUID` is not
    implemented in the Jest environment.
42. **Eight weekday signs, Wednesday split at noon.** People born on a Wednesday before noon get
    Wednesday (tusked elephant). From noon onwards they get Rahu (tuskless elephant). The
    birth-date finder asks about the afternoon with a separate switch, because many people don't
    know their exact birth time. Each sign keeps its traditional animal, planet and direction.
    The compass is drawn as plain geometry, and there are no pagoda, Buddha or other sacred
    images. Mood lines are playful and reflective. `check:content` rejects health or money
    wording in them.
43. **Lesson progress is a list of finished lesson ids** stored in settings. A lesson counts as
    finished when the user taps the finish button, not when they open it, so the count shows
    lessons actually read.
44. **Sound is off by default.** Tarot is often used in quiet moments and in public. The three
    effects are synthesised by `scripts/render-sounds.ts`, so the app has no third-party audio
    licences. On iOS they respect the silent switch and mix with other audio.
45. **Export is a JSON file shared through the system share sheet**, so the user chooses where it
    goes (Files, Drive, email…). The file has no device seed, because that value only
    personalises the daily card. Deleted readings are not included.
46. **Delete my data is total and local.** It removes every row, cancels reminders and resets
    every setting, including the seed, so a fresh Card of the Day sequence starts. It then
    returns to onboarding. Cloud data (Phase 6) has its own delete control.
47. **Legal texts are templates with configured variables.** `data/legal.json` (en + my) uses
    `{appName}`, `{publisher}` and `{contactEmail}`. A section that needs a value that isn't set
    in `.env` (`PUBLISHER_NAME`, `SUPPORT_EMAIL`) is hidden instead of showing a placeholder. The
    effective date (`LEGAL_EFFECTIVE_DATE`) appears only when set. These are templates, not legal
    advice. Have them reviewed before publishing.
48. **Onboarding step 3 only saves on "Get started".** Skipping discards the name, sign and
    reminder choice made on that screen. The reminder switch asks for notification permission
    when turned on and stays off if permission is refused.
49. **Burmese-safe inputs** (`TextField`) turn off autocorrect and spell-check, which break up
    Myanmar syllables on several keyboards. They use the Myanmar font whenever the text contains
    Myanmar script and keep the 1.8× line height. Numeric fields also accept Burmese digits
    (၀–၉).
50. **Content review list.** Lessons, weekday-sign texts and legal texts were written by AI in both
    languages and are listed in `data/content.review.json` for a native-speaker review, like the
    card and UI strings.
51. **Cloud backup of the journal, portable settings and Card of the Day history** (a Cloudflare
    Worker + D1 since decision 69; first built on Supabase), behind the `SyncBackend` /
    `SyncAuth` interfaces. Settings and draws are tiny (one row, and ~50 bytes per revealed day),
    so they use ordinary SQL tables, not object storage. Settings sync as one blob,
    last write wins. Draws never change once revealed: the first reveal of a day wins, only the
    journal link can be added later. Still device-only: the name and the device seed (the privacy
    text says they never leave the phone), the reminder on/off switch (needs this phone's
    notification permission), the onboarding flag and the free share count.
52. **Email one-time code, not magic links or passwords.** Codes work without deep-link setup,
    on any email app, and in places where links open in the wrong browser. Burmese digits typed
    into the code field are converted.
53. **Last write wins by the device's `updatedAt`, enforced on both sides.** The brief asked for
    this. The pull cursor uses the *server* clock, so a phone with a wrong clock can't hide
    changes from the feed. Its timestamps can still win or lose a conflict, which is an accepted
    limitation of LWW. Deletes are tombstones that win only if they are newer.
54. **Sync never blocks the UI.** Readings are always written locally first. Sync runs in the
    background after a short debounce, and errors appear only in Settings, as a gentle line.
55. **Account deletion through an Edge Function.** App Store guideline 5.1.1(v) requires in-app
    account deletion. Deleting an auth user needs the service-role key, which must never ship in
    the app, so the Worker's `DELETE /v1/account` does it for the signed-in user.
56. **Pinned dependency versions at least two weeks old** (`react-native-url-polyfill` 3.0.0) to avoid freshly published releases.
57. **No RevenueCat key means no paywall, not locked features.** A build without monetisation
    (development, or a first free release) should never show features nobody can buy. The web
    preview has no purchases either.
58. **"Unlimited export" means sharing reading images.** The free plan can share 3 per calendar
    month (local time) and Premium has no limit. The JSON data export in Settings stays free,
    because people must always be able to take their data with them. The count is stored on
    the device, so reinstalling resets it. That is acceptable for a soft limit.
59. **Premium status is cached locally.** It updates from RevenueCat on launch and whenever
    the entitlement changes, so a subscriber offline in a lift still has Celtic Cross.
    RevenueCat's own cache also answers `getCustomerInfo` offline.
60. **The paywall preselects the yearly package**, lists it first and labels it "Best value".
    Store price strings are shown as they are, because they are already localised (kyat,
    grouping) by the store. The Burmese renewal text keeps "Google Play → Subscriptions" in
    Latin script, as that is what users see in the Play Store.
61. **Local payments are offer and promo codes sold outside the app**, never a custom checkout
    inside it. The section shows only when configured, and `docs/MONETIZATION.md` warns about
    store policy. "Redeem a code" uses Apple's native offer-code sheet and Play's redeem page.
62. **react-native-purchases 10.9.1** (released 2026-09-10) is pinned. It is autolinked and
    needs no config plugin. A development build is required.
63. **The app icon is two tarot cards with a crescent moon**, not the card-back lotus. It reads
    clearly at small sizes and avoids any religious reading of the icon. It is drawn from code
    (`scripts/render-icons.ts`) like the other art.
64. **Store screenshots are captured from the web build** with Playwright at the store sizes
    (iPhone 6.9" 1290×2796, Android 1080×1920), in English and Burmese, with no marketing
    caption bands. Caption text is in `STORE-LISTING.md` if you want to add bands in a design
    tool.
65. **Unneeded Android permissions are blocked** (`RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, external
    storage, media-playback foreground service), and expo-audio is configured without a
    microphone or background audio. This keeps the Data safety form and permission list minimal.
    `ITSAppUsesNonExemptEncryption` is `false`, because the app only uses standard HTTPS.
66. **eas.json uses remote app versions with `autoIncrement`** for production, APKs for
    development and preview, and an AAB for production. Play submissions start as a draft on the
    internal track. Secrets (`SYNC_URL`, `REVENUECAT_*`, …) belong in EAS environment
    variables (`eas env:create`), because `.env` is gitignored and EAS doesn't upload it.
67. **Burmese is a Google Play listing language only.** App Store Connect has no Burmese
    localization, so the App Store listing is in English and mentions Burmese support.
68. **Birth chart: Western tropical, whole-sign houses, fully offline.** Planet positions come
    from `astronomy-engine` (pure JS) in `src/astro/`; the Ascendant and Midheaven are computed
    from sidereal time, and houses are Whole Sign so they work at every latitude. Birth place is
    picked from a bundled list of 4,252 cities (`data/cities.json`, GeoNames, CC BY 4.0) with its
    IANA time zone, so no network call or location permission is needed. The place is saved as a
    snapshot (name, coordinates, zone) in settings. Birth date, optional time and place **do sync**
    with the cloud backup (privacy text and store disclosures say so). With no birth time the chart
    is calculated for noon and the Ascendant, houses and exact Moon are left out. The lunar node is
    the mean node, shown as Rahu in Burmese. Readings (`data/chart-readings.json`) are short and
    playful, in the same entertainment-only tone as item 42, and each placement links to its
    Golden Dawn tarot card via `src/astro/astroCards.ts`.
69. **Cloud backup moved from Supabase to a Cloudflare Worker + D1.** Supabase's free tier pauses
    idle projects and has no backups, which needed a keep-alive and a weekly encrypted dump just
    to stay safe. D1 never pauses and has 7-day point-in-time restore, all inside Cloudflare's
    free plan. Nobody had signed in on Supabase (all tables were empty on 2026-11-25), so there was
    no data to migrate. Trade-offs: the Worker owns authentication, so it is deliberately small
    and standard. Google sign-in is an OAuth code flow with PKCE between the app and the Worker
    (no new native module); the Worker swaps Google's code for an identity and hands the app a
    single-use code that only works with the app's verifier. Sessions are opaque random tokens
    stored hashed in D1 (no JWTs, so nothing to forge or refresh). Every query is scoped by
    `user_id` in the Worker, replacing row-level security. Email one-time codes and Apple
    sign-in were dropped (email needed SMTP and was off in production; Apple is iOS only and iOS
    has no backup yet). Builds 22 to 25 still point at Supabase and simply stop syncing.
70. **Expo SDK 58 (expo 58.0.26), resolved with `npm install --before=<date>`.** Brings React
    Native 0.88, React 19.3, Reanimated 4.7 / Worklets 0.13, Gesture Handler 3 and View Shot 6.
    To keep item 56's two-week rule, the lockfile was generated with `--before=2026-11-19`, and the
    versions come from expo 58.0.26's own `bundledNativeModules.json`, not `expo install --fix`
    (which picks the newest patches). `expo-doctor` therefore lists a few newer patch releases;
    that is expected. Code changes: refs use RN 0.88's `ScrollViewInstance` / `HostInstance`
    types, and the card image maps are typed as asset numbers. Tests moved to Testing Library 14
    (`render`, `fireEvent` and `act` are async; `test-renderer` replaces `react-test-renderer`).
    Jest uses Reanimated's resolver and transforms `@shopify/flash-list` (now ESM). Keep `waitFor`
    callbacks synchronous: expo-router's `renderRouter` turns on fake timers, and an async
    callback there left the tree mounted into the next test.
