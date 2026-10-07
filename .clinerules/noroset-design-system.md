# Noroset Design System & Agentic UI Specification (v3.2 — Cline + DeepSeek Master Spec)

You are generating frontend React/Next.js code for **Noroset**, an enterprise multi-tenant Agentic BPaaS platform (`NoroCore`, `NoroForm`, `NoroData`, `NoroFlow`, `NoroLink`, `NoroReport`, and `n8l` public link-box pages). Every component, route, and Tailwind CSS class you write MUST strictly obey the deterministic rules in this specification.

---

## 1. Component Foundation: `shadcn/ui` + `persianlabs/ui` (`@persianlabsui`)

Noroset is built on **PersianLabs UI** (`https://github.com/persianlabs/ui` / `https://ui.persian-labs.ir/llms.txt`), an RTL-first `shadcn/ui` preset built on `@base-ui/react` primitives.

### Rule DS-01: Mandatory Registry Primitives & RTL Rules
1. **Direction Context:** Wrap root layouts in `<DirectionProvider direction="rtl">` from `@persianlabsui/direction`.
2. **`data-slot` & Class Merging:** Preserve `data-slot="..."` attributes on all sub-components and merge classes with `cn()` (`@/lib/utils`) and `cva`.
3. **Domain-Specific `@persianlabsui` Components (Never Reinvent with Raw HTML):**
   - **Jalali Date & Time:** `@persianlabsui/calendar`, `@persianlabsui/date-picker`, `@persianlabsui/time-picker`.
   - **Iranian Banking & Currency:** `@persianlabsui/bank-input` (16-digit Card & 24-digit IBAN/Shaba validation + automatic bank logo detection via `persianlabs/icons`) and `@persianlabsui/toman-icon`.
   - **Location & Phone:** `@persianlabsui/city-selector` (Province -> City) and `@persianlabsui/mobile-number-input`.
   - **QR, Vouchers & Sharing:** `@persianlabsui/qr-code` and `@persianlabsui/receipt-printer`.
   - **Navigation & Pagination:** `@persianlabsui/pagination`, `@persianlabsui/breadcrumb`, `@persianlabsui/command`.
   - **AI Co-pilot Chat:** `@persianlabsui/message` (`MessageGroup`, `Message`, `MessageAvatar`, `MessageContent`, `MessageFooter`).
4. **Logical CSS Properties Only:**
   - **FORBIDDEN:** `ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`, `text-left`, `text-right`, `border-l-*`, `border-r-*`, `rounded-l-*`, `rounded-r-*`.
   - **MANDATORY:** `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`, `border-s-*`, `border-e-*`, `rounded-s-*`, `rounded-e-*`.
   - Directional icons (arrows, chevrons, pagination next/prev) MUST include `rtl:-scale-x-100`.
5. **Numerals & Bidirectional Isolation:**
   - Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to all numbers, amounts, dates, page numbers, and `confidence_score` badges.
   - Wrap all technical LTR strings (UUIDs, JSON keys, SQL/API URLs, IBANs, trace IDs, subdomains) inside `<bdi dir="ltr" className="font-mono">`.

---

## 2. Next.js App Router Topology & Total Isolation of `n8l` (`*.n8l.ir`)

### Rule DS-02: Zero-Auth & Zero-Workspace Isolation for `n8l` Public Link-Box Pages
Noroset strictly separates the **internal `NoroLink` builder/studio** (inside the authenticated workspace) from **`n8l`**, which is the organization's **public, zero-authentication Link-Box (hub of organizational links)** served on `*.n8l.ir`:

| UI Surface | Next.js App Router Directory | Production Host / Subdomain | Authentication & Bundle Boundary |
| :--- | :--- | :--- | :--- |
| **1. Core & Workspace** (`data-surface="workspace"`) | `app/(workspace)/...`<br>*(Internal NoroLink Studio lives in: `app/(workspace)/norolink/...`)* | `app.noroset.com` | **Full Tenant Auth Guard (`platform_users` + `tenant_memberships` RLS).** Windows 11 Work OS (`NoroCore`, `NoroForm`, `NoroData`, `NoroFlow`, `NoroLink` Studio, `NoroReport`). |
| **2. Public Marketing** (`data-surface="marketing"`) | `app/(marketing)/...` | `noroset.com` | **Public Website.** Landing pages, pricing, and `catalog_agent_blueprints` Marketplace. |
| **3. `n8l` Public Link-Box** (`data-surface="n8l"`) | `app/n8l/[tenantSlug]/...`<br>*(Standalone `layout.tsx` and `app/n8l/_components/...`)* | `[tenantSlug].n8l.ir`<br>*(or `n8l.ir/[tenantSlug]`)* | **ZERO AUTHENTICATION & ZERO WORKSPACE COUPLING.** Public Link-Box of the organization's links. Must NEVER import `(workspace)` layouts, auth/session providers, or internal stores. |

### Rule DS-03: `n8l` Subdomain Rewrite & Workspace Redirect Handoff
1. **Middleware Auth Bypass (`src/middleware.ts`):**
   - Requests matching `<tenantSlug>.n8l.ir` or `/n8l/*` MUST bypass all authentication and RBAC checks in middleware and rewrite transparently to `/n8l/<tenantSlug>${pathname}`.
2. **Zero Auth Logic Inside `app/n8l`:**
   - Never read user auth tokens, session cookies, or `tenant_memberships` inside `app/n8l`.
3. **Workspace Redirect Handoff:**
   - When a link item in the `n8l` Link-Box points to an internal workspace destination (e.g., `https://app.noroset.com/...`), `n8l` performs a plain external navigation/redirect (`<a href="...">`). The target Workspace page is solely responsible for checking authentication and prompting login if needed.

---

## 3. Three-Surface Visual & Light/Dark Theme Matrix

Each of the 3 isolated surfaces supports both **Light (`.light`)** and **Dark (`.dark`)** modes:

### 3.1 Surface 1: Core & Workspace (`data-surface="workspace"` — `app/(workspace)`)
- **Structural Hierarchy (Windows 11 Desktop + Fluid Module Surfaces, No MICA Card Boundaries):**
  - **Layer 0 (Desktop Wallpaper):** Customizable desktop background (`tenants.branding_tokens.wallpaper`) with top **Desktop Suite Bar** and bottom **Windows 11 Taskbar**. Never wrap the workspace in a single "Mother Window".
  - **Layer 1 (Fluid Module Surface — `win11-mica-window`):** The active module renders edge-to-edge inside the desktop canvas as a **borderless, shadowless, un-rounded fluid surface** (`win11-mica-window` behaves as a layout container, not a card). The legacy Window Titlebar (`—`, `□`, `✕`) inside the module body is **removed**. The surface spans full available width (`w-full`) and height (`flex-1`, `min-h-[70vh]` floor) with padding carried by the surface itself (`px-4 py-5 sm:px-6 sm:py-6`), never by a wrapper card.
  - **Layer 2 (Internal Solid Cards — `win11-card`):** **Only for repeated, bounded entities** (KPI tiles, record lists, chart panels, entity rows). Never use `win11-card` as an outer bounding wrapper around a whole module view or tab body — that reintroduces the removed MICA boundary.
  - **Layer 3 (Nested Grouping — `win11-nested-card`):** Reserved strictly for genuine sub-grouping inside a Layer 2 card (stage list items, per-column rows, drill-down blocks).
- **Active Module Branding Lives in the Suite Bar (v3.3 rule):**
  - The active module's **colored logo badge + Persian title + quick metadata** (route path, record/task counters, SLA status) MUST render inside the top **Desktop Suite Bar**, immediately next to the tenant/workspace switcher — never inside a module-body card header.
  - **Structure:** `[Suite Bar] = [ Workspace Switcher (Business → Workspace) ] | [ Active Module Badge + Title + LTR route ] … [ tenant tagline / actions ]`.
  - The active module is derived from the route (`pathname.startsWith(m.href)`, longest-match wins) and updates instantly on navigation; the switcher's `Skeleton` occupies the same geometry (`h-4 w-32`) so `CLS = 0` during hierarchy load.
  - The bottom **Taskbar** keeps the module launcher role (icon + label, `aria-label` preserved); it is a switcher, not the primary branding surface.
- **Identity Discipline (Google Workspace + M365 Hybrid):**
  - **Unified Primary Action:** All primary buttons across all 5 modules use a single unified blue (`#0B57D0` in light, `#3B82F6` in dark) so semantic status colors never clash.
  - **Module Differentiation:** Strictly via colored module logo badges in the **Suite Bar** (active module) and the **Taskbar** (launcher): `NoroCore`: `bg-zinc-600`, `NoroFile`: `bg-amber-600` (free core utility), `NoroForm`: `bg-purple-600`, `NoroData`: `bg-emerald-600`, `NoroFlow`: `bg-sky-600`, `NoroLink` Studio: `bg-teal-600`, `NoroReport`: `bg-indigo-600`.
  - **Tenant Differentiation:** Render tenant logo and name (`tenants.branding_tokens`) strictly inside the Top Desktop Suite Bar pill.
- **Suite Bar Geometry:** `sticky top-0 z-20`, `min-h-12`, `flex-wrap items-center justify-between gap-x-3 gap-y-2` (the row wraps instead of truncating branding on narrow viewports), `px-4 py-1.5`, `border-b border-white/75 bg-zinc-100/80 backdrop-blur-2xl` / `dark:border-white/10 dark:bg-zinc-900/80`. Any technical identifier in the bar (route, slug) MUST be wrapped in `<bdi dir="ltr" className="font-mono tabular-nums">`.
- **Module Surface Contract:** Root element MUST be `<section data-layer="module-surface" className="win11-mica-window ...">`; the shell `<main>` owns the Taskbar rail gutter (`flex w-full flex-1 flex-col pe-14`) so module surfaces receive the full remaining width. The **viewport** — never an inner `<main>` scroller — owns the workspace's vertical scroll: with the root `<html>` pinned to `dir="ltr"`, that scrollbar is painted at the **window's right edge, outside the docked right sidebar**, while the sidebar (`sticky top-0 h-screen`) stays pinned and the module content scrolls under it. Never turn `<main>` into an `overflow-y-auto` container (it re-inserts the scrollbar in the gap between the sidebar and the content) and never add `overflow-x: hidden` to `<body>` (it creates a scrollport that never scrolls and silently disables `sticky`).

#### Rule DS-07: No Outer MICA Card Boundaries (Full-Space Utilization)
1. **FORBIDDEN:** Wrapping a module view, module page, or module tab body in `win11-card`, or any `border` + `rounded-*` + `shadow-*` + backdrop-blur composition that reconstructs a window frame.
2. **FORBIDDEN:** Re-adding an in-body Window Titlebar (`—` `□` `✕`) or a duplicated module `<h1>` inside the module surface — the Suite Bar owns module identity.
3. **MANDATORY:** Inter-section spacing uses `gap-*` on a flex column (`flex flex-col gap-4`/`gap-5`) — never `mt-*`/`mb-*` chains and never physical `ml/mr/pl/pr`.
4. **PERMITTED:** `win11-card` / `win11-nested-card` **only** for genuinely repeated or bounded entities. When used, they group content **inside** the fluid surface and must not span the entire surface as a single bounding box.
5. **Split-pane modules** (`NoroData`, `NoroFlow`, `NoroForm`) keep their column grids inside the fluid surface (`grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]`) — the sidebar and main pane are the Layer 2 boundaries, not an outer card.
6. **Per-module application:** remove the outer `win11-card` and keep `window` semantics only via the fluid surface — `NoroCore` (KPI grid, tenant/governance panels), `NoroFile` (two-column read-only drive + org documents), `NoroForm` (schema sidebar + studio), `NoroData` (table sidebar + view tabs), `NoroFlow` (tab bar + inbox/studio/radar), `NoroLink` (connections + n8l link-box + cursor logs), `NoroReport` (tab bar + overview/builder/diagnostics). In every case the module's own error/notice/`shadow-locked` alerts remain the first children of the fluid surface and MUST NOT be nested inside a card.
7. **Loading skeletons** must mirror the fluid geometry (`h-full w-full` blocks or the same grid template) so the removal of the card frame introduces **zero CLS**.

| Token Role (`workspace`) | Light Mode (`.light`) Classes / Values | Dark Mode (`.dark`) Classes / Values |
| :--- | :--- | :--- |
| **Layer 0: Desktop Canvas** | Light scenic/mesh wallpaper (`bg-slate-200`) | Dark carbon/aurora wallpaper (`dark:bg-zinc-950`) |
| **Layer 1: Fluid Module Surface (`win11-mica-window`)** | **Borderless / shadowless / square** (`w-full flex-1 px-4 py-5 sm:px-6 sm:py-6`); no `border`, `shadow`, or `rounded` | Same — no border, no shadow, no radius; inherits the canvas |
| **Layer 2: Internal Card (`win11-card`)** | `bg-white border-zinc-200/80 text-zinc-900 shadow-2xs` | `dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100` |
| **Layer 3: Nested Card (`win11-nested`)** | `bg-slate-50 border-zinc-200/60 text-zinc-700` | `dark:bg-zinc-950/90 dark:border-zinc-800/80 dark:text-zinc-300` |
| **Unified Primary CTA** | `bg-[#0b57d0] hover:bg-[#0842a0] text-white` | `dark:bg-blue-500 dark:hover:bg-blue-400 dark:text-zinc-950 font-semibold` |
| **AI Agent Surface (`AI_AGENT`)** | `bg-gradient-to-br from-blue-50 via-violet-50 to-pink-50 border-violet-200/80` | `dark:from-blue-950/35 dark:via-violet-950/35 dark:to-pink-950/25 dark:border-violet-500/30` |
| **AI Pill Badge (`ai-pill-badge`)** | `bg-gradient-to-r from-blue-100 via-violet-100 to-pink-100 text-violet-950 border-violet-300` | `dark:from-blue-900/40 dark:via-violet-900/40 dark:to-pink-900/40 dark:text-violet-200 dark:border-violet-500/40` |
| **Full-Template Alert: Danger** | `bg-rose-500/15 border-rose-500/40 border-s-4 border-s-rose-600 text-rose-950` | `dark:bg-rose-500/20 dark:border-rose-500/40 border-s-4 border-s-rose-500 dark:text-rose-100` |
| **Full-Template Alert: Warning (`NEEDS_HUMAN_REVIEW`)** | `bg-amber-500/15 border-amber-500/40 border-s-4 border-s-amber-500 text-amber-950` | `dark:bg-amber-500/20 dark:border-amber-500/40 border-s-4 border-s-amber-400 dark:text-amber-100` |
| **Full-Template Alert: Success** | `bg-emerald-500/15 border-emerald-500/40 border-s-4 border-s-emerald-600 text-emerald-950` | `dark:bg-emerald-500/20 dark:border-emerald-500/40 border-s-4 border-s-emerald-500 dark:text-emerald-100` |

#### NoroFile (Read-Only Drive) & NoroCore (Credit Dashboard)

- **`NoroFile` (`/norofile`) — free core utility.** Renders `.norodata` tables (both `is_shadow=true` shadow tables and active tables) in **Read-Only mode** plus organizational documents from `ai_knowledge_chunks`. Editing, advanced filtering, and bulk export are disabled. When any shadow table exists, surface a **`disabled`/`shadow-locked`** amber alert with the single Unified Primary CTA **"ارتقا به NoroData برای ویرایش"** (calls `POST /norodata/activate`).
- **`NoroCore` (`/norocore`) — credit wallet hub.** Displays the central AI credit wallet balance (`ai_tenant_settings.credit_config`), the list of hired AI agents with their `creditMultiplier`/`minCreditRequired`, per-member Credit RBAC (`aiTierAccess`, `monthlyCreditLimit`, `creditsUsedThisMonth`), and the Advisory Agent chat (via `@persianlabsui/message`). All balances/amounts use `tabular-nums`.

### 3.2 Surface 2: Public Marketing Website (`data-surface="marketing"` — `app/(marketing)`)
- **Zero OS Chrome:** NEVER render Windows 11 wallpapers, window titlebars (`— □ ✕`), or taskbars.
- **Light Mode:** Background `bg-white`, alternate sections `bg-zinc-50`, Bento cards `bg-white border-zinc-200 shadow-xs`, primary CTA `bg-zinc-950 text-white hover:bg-zinc-800`.
- **Dark Mode:** Background `dark:bg-zinc-950`, alternate sections `dark:bg-zinc-900/40`, Bento cards `dark:bg-zinc-900/90 dark:border-white/10`, primary CTA `dark:bg-white dark:text-zinc-950`.

### 3.3 Surface 3: `n8l` Public Organization Link-Box (`data-surface="n8l"` — `app/n8l`)
- **Purpose & Layout:** Public Link-Box / Bio-Hub of the organization's external and internal entry links (`max-w-lg mx-auto` single-column stack on mobile, optional `max-w-2xl` 2-column Bento Link-Box on desktop).
- **100% Tenant Branded:** Directly binds `--primary` and `--radius` in `app/n8l/[tenantSlug]/layout.tsx` to `tenants.branding_tokens`.
  - **Light Mode:** Subtle tinted canvas (`bg-slate-50`), tactile link cards (`bg-white hover:bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 min-h-14 shadow-xs flex items-center justify-between transition-transform active:scale-[0.99]`), featured CTA link card (`bg-[var(--tenant-primary-light)] text-white`).
  - **Dark Mode:** Canvas `dark:bg-zinc-950`, link cards (`dark:bg-zinc-900 dark:hover:bg-zinc-800/80 dark:border-zinc-800 text-zinc-100`), featured CTA link card (`dark:bg-[var(--tenant-primary-dark)] text-zinc-950 font-bold` with OKLCH lightness clamped to `L >= 0.65` for WCAG AA contrast).
- **Core `n8l` Components:** Organization Identity Header (Logo, Verified badge, description), `@persianlabsui/qr-code` share dialog/drawer, Category Filter Pills, Search input (when links > 8), and Link Cards with external/redirect arrow (`rtl:-scale-x-100`).

---

## 4. Frontend Pagination, URL State & Addressing Logic

### Rule DS-04: URL-Synchronized Pagination & State (`searchParams` / `nuqs`)
All pagination, filtering, sorting, and multi-window workspace layouts MUST be synchronized with URL query parameters using **ASCII integers in the URL** (`?page=2&limit=25`) while rendering **Persian tabular numerals** (`صفحه ۲ از ۱۰`) in the UI:

| Surface & Use Case | Desktop Pattern (`>= 1024px`) | Mobile Pattern (`< 768px`) | Standard URL Query Schema |
| :--- | :--- | :--- | :--- |
| **`workspace` Tables & Inboxes**<br>(`NoroData`, `NoroFlow` Inbox) | **Window Status-Bar Pagination:** Dock `@persianlabsui/pagination` inside the bottom footer of the Mica window + Page Size `<Select />` (`25 / 50 / 100`) + total record counter (`نمایش ۱–۲۵ از ۱,۴۸۰ رکورد`). | **Stacked Cards + "Load More":** Hide numbered page buttons. Render stacked summary `<Card />` items with a full-width `min-h-11` **"مشاهده ۲۵ رکورد بعدی"** button or `IntersectionObserver` skeleton. | `?page=1&limit=25&sort=created_at.desc&q=...` |
| **`workspace` High-Volume Partitioned Logs**<br>(`NoroLink` Studio Logs, `ai_audit_logs`) | **Cursor-Based Keyset Pagination:** "جدیدتر / قدیمی‌تر" (`<PaginationPrevious />` / `<PaginationNext />`) + live auto-refresh toggle. Never use `OFFSET` on partitioned log tables. | Infinite scroll list with sticky top time-range filter chip (`۱ ساعت اخیر`, `امروز`). | `?cursor=eyJ...&limit=50&status=ERROR` |
| **`workspace` Module Focus & Density** | Persist the `focus` module in the URL so refreshing or sharing a link re-opens the exact module surface (v3.3: one full-bleed surface at a time — no split multi-window shells). | Automatically renders only the `focus` module in the full-screen mobile shell. | `?focus=noroflow` |
| **`n8l` Public Link-Box**<br>(`app/n8l/[tenantSlug]`) | **Category Filter Pills + Instant Search:** URL-synced group tabs (`همه لینک‌ها`, `فرم‌های عمومی`, `پشتیبانی`, `ورود پرسنل`) + **"نمایش لینک‌های بیشتر"** if a category exceeds 12 links. | Horizontal swipeable category pills + vertical touch link-cards (`min-h-14`). | `?group=forms&q=...` |
| **`marketing` Marketplace & Articles**<br>(`app/(marketing)/marketplace`) | **SEO-Crawlable Numbered Pagination:** `@persianlabsui/pagination` using real `<a href="?page=2">` links + category filter pills. | Simplified `<PaginationPrevious />` + `صفحه ۲ از ۸` + `<PaginationNext />` (`min-h-11`). | `?category=finance&page=2` |

---

## 5. Dual Density (`comfortable` vs. `compact`) & Responsive Viewport Rules

### Rule DS-05: Dual Density System (`data-density="comfortable" | "compact"`)

| Component / Element | `comfortable` (Default for `NoroForm`, `NoroReport`, `marketing`, `n8l` link-box, and ALL Mobile viewports) | `compact` (Default for Desktop `NoroData`, `NoroFlow`, `NoroLink` Studio) |
| :--- | :--- | :--- |
| **Control Height (`Input`, `Button`, `Select`)** | `h-10 px-3.5 text-sm` (`40px` desktop / `min-h-11` `44px` mobile) | `h-8 px-2.5 text-xs` (`32px`) |
| **Table Row Height (`TableRow`)** | `h-12 px-4 py-3 text-sm` (`48px`) | `h-8 px-2.5 py-1 text-xs` (`32px`) |
| **Card / Section Padding** | `p-5 md:p-6 gap-4` | `p-3 md:p-3.5 gap-2.5` |
| **Badge / Pill Sizing** | `px-2.5 py-1 text-xs` | `px-1.5 py-0.5 text-[11px]` |

### Rule DS-06: Desktop (`>= 1024px`) vs. Mobile (`< 768px`) Adaptation
- **Workspace on Desktop:** One **fluid, full-bleed module surface** (`win11-mica-window`, no card frame — Rule DS-07) occupying the desktop canvas above the floating bottom Taskbar; the active module's badge/title sits in the Suite Bar. Multi-window Snap Layouts are **not** part of the current standard (a single focused module surface per view).
- **Workspace on Mobile (`< 768px`):** Collapses into a **Single-App Full-Screen Mobile Shell (`min-h-[100dvh]`)** with sticky top App Bar, fixed bottom 5-slot Navigation Bar (`pb-[env(safe-area-inset-bottom)]`), and forced `comfortable` touch targets (`min-h-11`).
- **Dialogs & Pickers on Mobile:** Automatically render inside a swipeable bottom `<Drawer />` (`@persianlabsui/drawer` or `<Sheet side="bottom" />`).

---

## 6. Content-Driven & Viewport-Aware Component Selection Matrix

Select `@persianlabsui` / `shadcn/ui` components deterministically based on **Content Structure / Cardinality** and **Viewport**:

| Data / Content Intent | Cardinality / Condition | Desktop Component (`>= 1024px`) | Mobile Component (`< 768px`) |
| :--- | :--- | :--- | :--- |
| **Single-Choice Input** | `2 – 3` options | Inline `<RadioGroup />` or Segmented `<Tabs />` | Full-width stacked `<RadioGroup />` touch cards (`min-h-11`) |
| **Single-Choice Input** | `4 – 7` options | `@persianlabsui/select` (`<Select />`) | Bottom `<Drawer />` option list or native-feel `<Select />` |
| **Single-Choice Input** | `8+` options or async search | Searchable Combobox (`<Popover />` + `@persianlabsui/command`) | Full-height bottom `<Drawer />` with sticky search `<Command />` |
| **Multi-Choice Input** | `2 – 5` options | Vertical/horizontal `<Checkbox />` group | Full-width touch-row `<Checkbox />` cards |
| **Multi-Choice Input** | `6+` options | Multi-select `<Command />` + removable `<Badge />` chips | Bottom `<Drawer />` multi-select with "تایید (N مورد)" footer |
| **Boolean Toggle** | Instant setting vs. Form field | `<Switch />` (instant effect) / `<Checkbox />` (requires form submit) | Full-width row (`min-h-11`) with `<Switch />` or `<Checkbox />` |
| **Date & Time (Jalali)** | Single date / Range / Time | `@persianlabsui/date-picker` + `@persianlabsui/time-picker` in `<Popover />` | `@persianlabsui/calendar` rendered inside bottom `<Drawer />` |
| **Iranian Geography** | Province & City | `@persianlabsui/city-selector` (inline 2-column or popover) | `@persianlabsui/city-selector` inside bottom `<Drawer />` |
| **Banking & Money** | Card, Shaba (IBAN), Toman | `@persianlabsui/bank-input` + `@persianlabsui/toman-icon` (`tabular-nums`) | Same with `inputMode="numeric"` and `<bdi dir="ltr">` |
| **Phone & OTP** | Iranian mobile & SMS verification | `@persianlabsui/mobile-number-input` + `<InputOTP />` | Same with `inputMode="tel"` and `autocomplete="one-time-code"` |
| **High-Density Records (`NoroData`)** | `norodata_records.data` JSONB rows | Virtualized `<DataTable />` (`compact` 32px rows, docked `@persianlabsui/pagination`) | **Stacked Summary `<Card />` List** + "Load More" button; tap opens full record in bottom `<Drawer />` |
| **Workflow & Inbox (`NoroFlow`)** | Process DAG + `noroflow_tasks` | Split pane: `<FlowCanvas />` + `<TaskInbox />` table | `<Tabs />` (`کارتابل وظایف` / `مراحل فرآیند`) + swipeable task cards |
| **AI Diff Review (`NEEDS_HUMAN_REVIEW`)** | `ai_original_output` vs. `human_corrected_output` | 2-column side-by-side `<AgentDiffReview />` inside Light Pastel Gradient card | Vertical inline diff (struck-through AI value above editable input) inside bottom `<Drawer />` |
| **Multimodal Capture (`NoroForm`)** | Text + Voice + OCR Image | Top-docked `<MultimodalIntake />` bar with live waveform & dropzone | Floating bottom pill (`🎙️ ثبت صوتی` / `📷 اسکن مدرک`) opening capture `<Drawer />` |
| **Public Link-Box (`n8l`)** | Organizational public links & QR | 1-or-2 column Bento Link Cards + `@persianlabsui/qr-code` modal | Vertical full-width tactile Link Cards (`min-h-14`) + QR bottom `<Drawer />` |

---

## 7. Mandatory 6-State Component Matrix & Self-Verification Gate

Every component across `workspace`, `marketing`, and `n8l` MUST implement all 6 states:
1. **`loading`:** Geometry-matching `<Skeleton />` blocks (`CLS = 0`).
2. **`empty`:** Clear Persian message + Dual CTA in `workspace` (Manual Create `bg-primary` + **"✦ استخدام ایجنت از مارکت‌پلیس"** `ai-pill-badge`).
3. **`error`:** Full-template rose alert (`bg-rose-500/15 border-s-4 border-s-rose-600`) with `<bdi dir="ltr">{trace_id}</bdi>` and Retry button (`aria-live="assertive"`).
4. **`disabled` / `shadow-locked`:** RBAC permission tooltip (`tenant_memberships.permissions`) or `<ShadowModuleUpsell />` glass preview when `norodata_tables.is_shadow = true`.
5. **`populated`:** Standard interactive state adhering to the Content-Driven Component Selection & Pagination Matrix.
6. **`ai-review` (`NEEDS_HUMAN_REVIEW`):** Full-template amber alert + `<AgentDiffReview />` capturing `extracted_rule` for `ai_feedback_memory`.

### DeepSeek Pre-Output Checklist (Verify Before Emitting Code)
- [ ] **Zero-Auth `n8l` Isolation:** Are public Link-Box pages placed strictly inside `app/n8l/[tenantSlug]` with zero imports from `(workspace)` or auth/session providers, and do links pointing to the workspace perform a plain redirect so the workspace handles its own authentication?
- [ ] **No Outer MICA Card Boundaries (DS-07):** Does the module view render as one borderless/shadowless `data-layer="module-surface"` surface (`w-full flex-1`), with `win11-card`/`win11-nested-card` used only for repeated or bounded entities, and is the active module's badge/title mounted in the Suite Bar rather than an in-body `<h1>`?
- [ ] **Surface & Theme Parity:** Did I apply the exact rules for the target surface (`workspace`, `marketing`, `n8l`) in both `.light` and `.dark` modes?
- [ ] **URL-Driven Pagination & Responsive Viewports:** Is pagination synced with URL query parameters (ASCII in URL, Persian `tabular-nums` in UI) and adapted for Desktop vs. Mobile?
- [ ] **Content-Driven Component Choice:** Did I choose the right `@persianlabsui` component based on cardinality and data type (`date-picker`, `bank-input`, `city-selector`, `qr-code`, `pagination`, `message`)?
- [ ] **RTL & Bidi Hygiene:** Are all directional classes logical (`ms-*`, `pe-*`, `text-start`), numbers `tabular-nums`, and technical IDs/URLs wrapped in `<bdi dir="ltr" className="font-mono">`?