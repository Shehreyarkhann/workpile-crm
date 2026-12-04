# Workpile Design System (v122)

The standard every screen is built and reviewed against. Reference class:
Linear / Stripe Dashboard / Notion — quiet, dense, monochrome-first.

## Principles
1. **One of everything.** One stage navigation per page, one card treatment,
   one button language, one icon set. Duplicated chrome is a defect.
2. **Monochrome first.** Ink on paper; Pine Deep is the only accent.
   Amber = attention, red = danger, nothing else gets a color.
3. **No emoji in product chrome.** One line-icon set (feather-style,
   1.8 stroke, currentColor). Status is a 7px dot + words, never a pill
   of tinted fill.
4. **Numbers are data.** Tabular numerals, right-aligned in tables,
   label + number only on stat surfaces — no explainer copy in product UI.
5. **Hairlines over shadows.** Cards separate by 1px borders; one soft
   shadow level exists, used sparingly.

## Tokens
- Type: Inter. Scale 12 / 13 / 14 / 16 / 20 / 24. Page title 22/800,
  −0.022em. Section labels 11px uppercase, +0.06em, slate.
- Spacing: 8pt grid (4, 8, 12, 16, 24, 32).
- Radius: 8 controls, 12 cards, 99 pills/dots.
- Color: Ink `#101613`, Slate `#5B6B62`, Faint `#85958A`, Paper `#F7F8F6`,
  Card `#FFFFFF`, Hairline `#E3EAE4`, Pine `#0E5C3A`, Pine Deep `#083B25`,
  Signal `#22C55E` (data only), Amber `#F59E0B`, Red `#B91C1C`.
- Elevation: `0 1px 2px rgba(16,24,20,.05)` — the only resting shadow.

## Components
- **Buttons:** 36px (32 small), radius 9, 600 weight. Primary = Pine Deep
  fill, white text. Secondary = white, hairline border. Icon buttons 36px
  square.
- **Sidebar:** 34px rows, 16px icons in an 18px slot, active = pale pine
  fill + Pine Deep text + pine icon. Counts = amber pill, right-aligned.
- **Pipeline stepper:** equal segments in one bordered bar; segment =
  stage label (11px caps), count, value. Active segment = Pine Deep fill,
  white text. It is the filter — no second chip row.
- **KPI strip:** one bordered bar, hairline-divided cells, number over
  label. No per-card colors, no top trims, no hover lift.
- **Tables:** 11px caps hairline header on `#FBFCFB`; rows 12–13px
  padding, hairline separators, hover tint; identifiers in Pine 12px 650;
  money right-aligned tabular.
- **Board:** flat columns (no tint), header = caps label + count chip +
  sum; cards white hairline, 12 radius, hover deepens border only.
- **Inputs:** 36px, radius 9; focus = pine border + 3px pine ring at 14%.

## Rollout
- v122: foundation (tokens, sidebar, topbar, stat cards) + Projects
  (header, KPI strip, pipeline bar, table, board).
- v123: Leads, Proposals, Work Queue, Home — one chip language, statuses
  as dot + word, KPI tiles flattened, emoji chrome replaced by the icon
  set across widgets and nav.
- v124: Work Queue actions — quick + primary buttons locked to fixed
  100px / 112px right-edge columns on every row; "Mine" renamed to
  "Assign to me".
- v125: JobDetail, Inbox, Planner + app-wide sweep — chain strip, tabs
  and section headers de-emoji'd, calendar/inspection/agent-step icons
  moved to the icon set, empty states plain.
- v126: Settings cards (the 2270–2396 band the v125 sweep skipped),
  Copilot, Ops Console, Reports — funnel bars to a monochrome pine
  scale, "· new" KPI tags dropped, server insight strings de-emoji'd,
  file/pulse/payment glyphs to the icon set, sub copy trimmed.
- Every app page has now had a design-system pass. The landing /
  marketing surface (SiteHome, Landing, snapshots) is intentionally
  untouched by the sweeps — it changes only through the
  screenshots-first approval flow.
