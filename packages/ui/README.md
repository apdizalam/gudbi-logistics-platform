# @gaarsi/ui

Shared React components for the Company and Super Admin dashboards. Every colour comes from
`@gaarsi/ui-tokens`; no raw values live here (the raw-hex check covers this package).

| Component    | Notes                                                                             |
| ------------ | --------------------------------------------------------------------------------- |
| `Button`     | primary (orange, navy words), secondary, ghost, danger; 32/40/48 px; `loading`    |
| `IconButton` | icon only; `label` is required and becomes the accessible name and tooltip        |
| `TextField`  | label, hint and error wired with `aria-describedby` / `aria-invalid`              |
| `Select`     | native select with the same label, hint and error                                 |
| `Card`       | white card, named by its heading; choose the heading level                        |
| `StatusPill` | every delivery status with icon and words; pass `label` to translate              |
| `DataTable`  | caption, `scope="col"` headers, numeric columns, empty row                        |
| `EmptyState` | icon in a navy disc, title, text, action                                          |
| `Sidebar`    | `company` or `platform` (PLATFORM ADMIN label, orange top border); `aria-current` |
| `Modal`      | named dialog, focus kept inside, Escape closes, focus returns to the opener       |

## Use in a dashboard

```css
@import 'tailwindcss';
@import '@gaarsi/ui-tokens/theme.css';
@import '@gaarsi/ui/styles.css'; /* lets Tailwind see this package's classes */
```

Add `@gaarsi/ui` to `transpilePackages` in `next.config.ts`. Pass Next.js `Link` to
`Sidebar`'s `link` prop for client-side navigation.

## Tests

`pnpm --filter @gaarsi/ui test`: component tests (Testing Library), axe accessibility checks on
every component, and a contrast test that reads `tokens.css` and checks every text and surface
pair the components use is at least 4.5:1. axe cannot measure contrast in jsdom, hence the
separate test.
