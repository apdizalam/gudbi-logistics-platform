# GUDBI — Brand Identity & Design System

> Source of truth: Notion. Exported 2026-12-14.

> 🎨 **Status 2026-12-14:** colours, typography, icons, tokens and 16 core components are ready for review. **The logo is not final**: three concepts await your choice (section 5). Live previews: [GUDBI brand identity](https://claude.ai/artifact/7wzWbFtXxFPYcEdZHd3w9x) · [GUDBI — Logo Exploration](https://claude.ai/artifact/TLZ4Ts74FqS2YQKzatvKnp) · [GUDBI Design System](https://claude.ai/artifact/EgZyXA5W7DYYP7F4ZEZYDu). Work is tracked in GUDBI Tasks, view "GUDBI — Brand Identity & Design System".

## 1. Brand Overview

GUDBI is a multi-company logistics and parcel delivery platform, starting in Borama, Somaliland. One identity covers the Flutter app (customer and driver), the Company Dashboard, the separate Super Admin Dashboard, the landing page, social media, marketing, presentations and future products.

|                |                                                                        |
| -------------- | ---------------------------------------------------------------------- |
| Tagline        | Smart Deliveries. Real-Time Tracking.                                  |
| Marketing line | Your Delivery, Always in Motion.                                       |
| Brand colours  | Deep Navy Blue #172554 · Vibrant Orange #FF8A24 (approved, fixed)      |
| Typefaces      | Plus Jakarta Sans (brand) · Inter (interface) · JetBrains Mono (codes) |
| Icons          | Lucide, 1.75 px stroke                                                 |

## 2. Brand Story

A delivery is a promise in motion, and most of the time nobody can see it: the customer calls to ask where the parcel is, the driver searches for an address described by landmarks, the company coordinates by phone. GUDBI makes that motion visible, from request to pickup to the door, and gives every company the same professional tools. The name GUDBI is the brand's own; this guide does not assign it a translated meaning.

## 3. Brand Positioning

A modern logistics technology platform that makes deliveries more transparent, efficient, connected and accessible, for customers, drivers and delivery companies, including companies that keep their own systems and connect through GUDBI's integration layer.

Attributes: technology-driven · customer-focused · logistics-oriented · simple and intuitive · scalable and future-ready.

## 4. Brand Personality

Trustworthy · Modern · Innovative · Reliable · Fast · Intelligent · Professional · Approachable.

Voice: say what happened and what happens next, in short plain sentences. Somali and English are both first-class, written natively. Numbers (status, ETA, price) always come from the system, never estimated in copy. Never claim features that don't exist yet.

## 5. Official Logo

> ⏳ **Decision needed.** Three original concepts are presented for review. Until one is approved, use the wordmark "GUDBI" in Plus Jakarta Sans ExtraBold with no symbol.

_(image not exported from Notion)_ — embedded file `gaarsi-logo-concepts.html` (logo concepts preview).

| Concept                         | Idea                                                                                          | Wordmark              | Strengths                                                                                                            | Weaknesses                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **A · Arrival G (recommended)** | A route loops into the letter G and ends at its crossbar; the orange parcel dot travels ahead | Plus Jakarta Sans 800 | Ownable letter mark; motion and arrival in one shape; clear at 16 px; the orange dot becomes a reusable brand device | Circular G marks are common, so the dot must always stay with it |
| B · Parcel Pin                  | A location pin carrying a parcel                                                              | Manrope 800           | Instantly says delivery + location                                                                                   | Least distinctive (widely used motif); parcel lost below 24 px   |
| C · Forward G                   | A slanted, squared G with an orange arrow crossbar                                            | Space Grotesk 700     | Strongest sense of speed; bold at 16 px                                                                              | Can read as a "sign out" icon; colder feel                       |

Full variation sheets for each concept: [Logo Exploration canvas](https://claude.ai/artifact/TLZ4Ts74FqS2YQKzatvKnp).

## 6. Logo Variations

Each concept already exists in: horizontal, stacked, symbol only, wordmark only, app icon, and light, dark, monochrome black and monochrome white versions, as clean vector SVG plus transparent PNG (`brand/logos/concepts/`). After approval the chosen concept gets the production set: primary horizontal, secondary stacked, symbol, wordmark, app icon (Android and iOS sizes), favicon (.ico + PNG sizes), PDF versions.

## 7. Logo Usage Rules

Draft until the logo is approved (`brand/guidelines/logo-usage.md`):

- Clear space at least the parcel-dot diameter (2 × stroke) on every side.
- Minimum size: symbol 16 px; horizontal logo 24 px tall on screen, 8 mm in print.
- Navy + orange on light backgrounds; white + orange on navy or dark; all-black or all-white when one colour is required.
- Not on orange, not on busy photos without a solid panel behind.
- Lockup: symbol height = 1.75 × wordmark cap height, gap = 0.22 × symbol height.
- Don't recolour, stretch, rotate, outline, add effects, re-type the wordmark, or drop the orange accent.

## 8. Color Palette

| Name                             | HEX                                   | Use                                                                                     |
| -------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------- |
| Deep Navy Blue                   | #172554                               | Structure: navigation, sidebars, headers, selected states                               |
| Vibrant Orange                   | #FF8A24                               | Action and motion: primary buttons, active delivery, progress, tracking dot. Fills only |
| White                            | #FFFFFF                               | Cards, forms, tables                                                                    |
| Light Background                 | #F8FAFC                               | Page background                                                                         |
| Main Text                        | #0F172A                               | Body text                                                                               |
| Secondary Text                   | #64748B                               | Labels and helper text, on white or the page background only                            |
| Border                           | #E2E8F0                               | Dividers, inputs                                                                        |
| Success / Error / Warning / Info | #16A34A / #DC2626 / #F59E0B / #2563EB | Icons and fills; darker text variants for words                                         |

Accessibility rules, measured on every build (0 failures in light and dark):

- Text on orange buttons is navy (6.24:1). **Never white on orange (2.36:1).**
- Orange-toned text uses #9E5616 (5.53:1), never #FF8A24 on white (2.36:1).
- On muted surfaces, secondary text uses #475569 (6.92:1), because #64748B measures 4.34:1 there.

Full scales (navy, orange, slate 50–950), light and dark semantic tokens, and hover, active, disabled and focus states: `design-system/tokens/colors.json`, `brand/guidelines/color-system.md`.

## 9. Typography

All open source (SIL OFL 1.1, licences checked in the packages), and they cover the Latin letters used for Somali.

| Family                    | Role                                                     |
| ------------------------- | -------------------------------------------------------- |
| Plus Jakarta Sans 700/800 | Wordmark, display, H1–H3                                 |
| Inter 400–700             | Body, labels, buttons, tables, numbers (tabular figures) |
| JetBrains Mono 500        | Tracking codes, API keys                                 |

Scale: Display 48/56 · H1 32/40 · H2 24/32 · H3 20/28 · H4 18/26 · Body Large 18/28 · Body 16/24 · Body Small 14/20 · Caption 12/16 · Label 12/16 caps · Button 15/20 · Data 14/20 · Code 13/20. Minimum 12 px; mobile body 16 px. Chosen after a side-by-side comparison of Inter, Manrope, Plus Jakarta Sans, DM Sans and Space Grotesk.

## 10. Iconography

Lucide 1.91.0 (ISC licence): outline style, 24 px grid, 1.75 px stroke, round caps and joins. Sizes 16 / 20 / 24 / 32. Inactive icons use the secondary text colour, active ones navy. Icon-only buttons always have an accessible label. The inventory maps home, delivery, parcels, tracking, location, drivers, customers, companies, reports, notifications, settings, profile, support, AI assistant, route, pickup, destination, delivered and in transit (31 SVG files in `brand/icons/interface/`).

## 11. Illustration Style

Shapes come from the product: smooth navy route lines, the orange dot (parcel or driver in motion), navy pickup pins and orange destination pins, simple isometric parcels. Flat fills in navy, orange and slate; no gradients, stock photos or faces. Empty states use one icon in a subtle navy disc. Background route patterns stay at 8% opacity or less. The full reusable set is planned after logo approval.

## 12. Design Tokens

One source (`design-system/tokens/*.json`) generates every platform output:

- **Colours:** brand, scales, semantic, light and dark.
- **Typography:** families, weights and the full scale.
- **Spacing:** 4 px base (2 to 96).
- **Radius:** 6 / 10 / 12 / 16 / 24 / full.
- **Shadows:** card, dropdown, floating, modal.
- **Other families:** opacity, icon sizes, component heights (32/40/48), breakpoints (640–1536), elevation and motion (120/180/260 ms).

Outputs: `web/tokens.css`, `web/tailwind-preset.js`, `flutter/lib/*.dart`, plus a contrast report.

## 13. Flutter Design System

Generated now: `AppPalette`, `AppColorsLight` / `AppColorsDark`, `AppTypography`, `AppSpacing`, `AppRadius`, `AppSizes`, `AppMotion`. Next (brand Phase F): Material 3 `ThemeData` for light and dark, component themes, bundled TTF fonts, reusable widgets, and six preview screens (customer dashboard, driver dashboard, delivery creation, live tracking, history, profile). The Dart files have not been compiled yet because there is no Flutter SDK in the build environment.

## 14. Web Design System

Next.js + Tailwind. Both dashboards import `tokens.css` and the Tailwind preset and share one component package. The Company Dashboard shows the company name in a navy sidebar. The Super Admin Dashboard has a "PLATFORM ADMIN" label and an orange top border, so the two are never confused. 16 components are specified with live previews in the [Design System](https://claude.ai/artifact/EgZyXA5W7DYYP7F4ZEZYDu): buttons, icon buttons, inputs, search/select, choice controls, status badges, tracking timeline, delivery card, data table, dialog, toast, sidebars, bottom nav/tabs, map markers, empty state, icon inventory.

## 15. Landing Page Direction

Planned after logo approval: navigation, hero ("Smart Deliveries. Real-Time Tracking."), product introduction, key features, how it works, live tracking showcase (phone preview with map, driver location and delivery status), customer benefits, company benefits, AI capabilities, call to action, footer. Anything not built yet is labelled "coming soon".

## 16. Social Media Identity

Planned after logo approval: social avatar (symbol on navy), LinkedIn company banner, Facebook cover, Instagram profile direction, email signature. Sizes are checked against each platform's current specification when the assets are made.

## 17. Marketing Assets

Planned after logo approval: social post, feature announcement, product launch, delivery promotion, partnership announcement and app screenshot templates; business card, letterhead, presentation cover, company profile cover, brand guideline cover.

## 18. Brand Asset Directory

| Asset                     | Location                                                                                                              | Status                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Logo concepts (SVG + PNG) | `brand/logos/concepts/`                                                                                               | In review                  |
| Logo generator            | `brand/tools/logos.py`                                                                                                | Ready                      |
| Guidelines                | `brand/guidelines/` (brand-guidelines, color-system, typography, logo-usage, contrast-report, brand-review-checklist) | Draft                      |
| Fonts + licences          | `brand/fonts/`                                                                                                        | Ready                      |
| Icons + licence           | `brand/icons/interface/`                                                                                              | Ready                      |
| Tokens + generators       | `design-system/tokens/`, `design-system/tools/`                                                                       | Ready                      |
| Web / Flutter foundations | `design-system/web/`, `design-system/flutter/`                                                                        | Generated                  |
| Live previews             | Logo Exploration canvas; GUDBI Design System                                                                          | Published (private to you) |

The repository files are delivered as `gaarsi-brand-identity-v0.1.zip` in the Claude conversation. They will be committed to `feature/brand-identity` once GitHub is connected.

## 19. Design Decisions

| Decision                         | Choice                                                                | Status                   |
| -------------------------------- | --------------------------------------------------------------------- | ------------------------ |
| Brand colours                    | Navy #172554 + Orange #FF8A24, unchanged                              | Approved (your brief)    |
| Text on orange                   | Navy, never white (white is 2.36:1)                                   | Proposed                 |
| Logo                             | Concept A, Arrival G, recommended                                     | **Awaiting your choice** |
| Brand typeface                   | Plus Jakarta Sans                                                     | Proposed                 |
| UI typeface                      | Inter                                                                 | Proposed                 |
| Icon library                     | Lucide 1.75 px                                                        | Proposed                 |
| Theme for MVP                    | Light only; dark tokens prepared                                      | Proposed                 |
| Secondary text on muted surfaces | New `text-on-muted` #475569 rather than changing the official #64748B | Proposed                 |
| Orange text step                 | #9E5616 (replaces earlier #C2410C note)                               | Proposed                 |
| Separate admin identity          | Super Admin sidebar label + orange top border                         | Proposed                 |

## 20. Future Brand Improvements

Basic trademark search before public launch · motion guidelines for the logo (route draw-in) · dark mode rollout · illustration library expansion · Somali-language marketing copy guide · accessibility audit with real users · brand usage on vehicles and rider gear.
