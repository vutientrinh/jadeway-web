# components/ui — controls v3

Source of truth: `docs/design/DESIGN.md` §4 (radius, elevation) and §4.1 (controls). Tokens live in `src/index.css`
(`--field`, `--field-border`, `--control-border`, `--control-border-hover`, `--primary-hover|active|soft`,
`--shadow-xs`, `--focus-ring`, `--error-ring`, `--radius-sm|md|lg`). No raw `<button>`, `<input>`, `<select>` or `<textarea>`
outside `src/components/**` (ESLint `no-restricted-syntax`). Gallery: `npm run dev` → `/dev/controls` (dev only).

## Button

`<Button variant size loading leadingIcon trailingIcon asChild />`

| Prop      | Values                                                                               |
| --------- | ------------------------------------------------------------------------------------ |
| `variant` | `primary` (default) · `secondary` · `soft` · `ghost` · `destructive` · `link`        |
| `size`    | `sm` 32 · `md` 40 (`default` = `md`) · `lg` 48                                       |
| `loading` | spinner replaces `leadingIcon`, label stays, width held, `aria-busy`, clicks ignored |
| `asChild` | style a link: `<Button asChild><Link to="/x">Open</Link></Button>`                   |

When to use which:

- `primary`: the one main action of a view area (Pay, Save, Place order). One per area.
- `secondary`: other actions next to a primary (Cancel, Export, Columns).
- `soft`: actions inside cards and rows (Add to cart on a product card, filter chips).
- `ghost`: toolbar and low-emphasis actions; icon buttons in dense UI.
- `destructive`: only inside a confirm dialog.
- `link`: inline text action in a sentence.
- `lg` for checkout, auth and mobile-width primary actions.

## IconButton

`<IconButton aria-label="Close" variant="ghost|secondary|soft" size="sm|md|lg" loading />` Square, `aria-label` is required by its type.

## Fields

`Input`, `Select`, `Textarea`, `SearchInput` share one style (`field-styles.ts`): 40 px (`fieldSize="lg"` 48), radius `md`,
`--field` fill, `--field-border` (2.1:1), `--shadow-xs`. Hover → `--control-border-hover`, focus → `ring` border + soft `--focus-ring` shadow,
`aria-invalid` → destructive border + soft `--error-ring` (also when focused), `disabled` and `readOnly` → `muted` fill.

- `Input` props: native input props + `fieldSize`, `leading` (icon/text, left), `trailing` (clear, unit `₫`, show password, right).
- `SearchInput`: `value`, `onValueChange`, leading search icon, clear button when not empty.
- `Select`: native `<select>` + chevron. Width goes on `wrapperClassName` (default `block w-full`; `w-auto` for an inline select beside a label), not `className`, which styles only the `<select>`; same API on `SearchInput` and `Input` with icons. `Textarea`: min 96 px.
- Money: `Input` with `trailing="₫"` and `className="text-right tabular-nums"`; the seller `MoneyInput` (digit grouping) still wraps `Input`.

### Field

`<Field label hint error required>` + one control. Wires `htmlFor`, `aria-describedby` (error first, then hint) and `aria-invalid`.
Pass a single element (props injected) or a render function `(p) => <Input {...p} />` for custom controls.

## SegmentedControl / QueueTabs

`<SegmentedControl label value onValueChange segments=[{value,label,count?,accessibleName?,to?}] mode="radio|nav" />`

- `radio` (default): radiogroup, one tab stop, arrows/Home/End select. Use for a value filter on the page.
- `nav`: links (`to`) or buttons with `aria-current`. Use when the selection is URL state.
- `QueueTabs` is `SegmentedControl mode="nav"` with the same props as before (`tabs`, `activeKey`, `onSelect`, `label`, `noun`).

## Checkbox, Radio, Switch

18 px, radius `sm` / full, `--input` outline, `primary` when checked (`Checkbox` also does `indeterminate`).
`Switch` 36 × 20, controlled (`checked`, `onCheckedChange`), `role="switch"`. All keep a 44 px target.

## DataTable (`components/DataTable.tsx`)

No inner scroll container: the page scrolls and the header is `sticky top-0`. `onRowClick(row)` or `rowHref(row)` makes the whole row
clickable and keyboard-reachable (Enter / Space) with a trailing chevron; clicks on links, buttons and inputs inside the row are ignored.
Row hover is `muted` at 60%.

## Radius and type

Only `rounded-sm` (6) · `rounded-md` (10) · `rounded-lg` (16) · `rounded-full`. No `rounded-xl`, `rounded-2xl`, bare `rounded`,
`text-2xl|3xl|4xl` or `text-[Npx]`; use `text-h1…text-caption`, `text-sm`, `text-xs`.
