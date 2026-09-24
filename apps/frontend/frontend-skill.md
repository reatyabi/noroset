---
name: noroset-design-system
description: Master design system for Noroset BPaaS. Enforces persianlabs/ui (RTL/IRANYekan), White-Label Glass Islands, and dual-density module layouts. Use for all UI/frontend tasks.
---
# Noroset Design System Guidelines

This skill enforces the meta-design system rules for Noroset, a multi-tenant BPaaS platform. All UI generation must strictly adhere to these architectural constraints.

## 1. Foundation & Framework
- **Component Base:** Strictly use `persianlabs/ui` (RTL adaptation of shadcn/ui). Import from `@/components/ui/*`.
- **No Raw HTML Elements:** Never use raw `<button>`, `<input>`, or `<table>`. Always use platform components.
- **Typography:** Use local `IRANYekan` from `frontend/public/fonts/iranyekan` for all prose and standard UI text. Keep `VazirmatnLocal` from `frontend/public/fonts/vazirmatn` as the complete fallback. Strictly use `font-mono` (monospace) for UUIDs, financial data, analytics, and NoroFlow node values to ensure tabular alignment.

## 2. Windows 11 Fluent Color Architecture
- **Base Palette:** The platform base palette follows the Windows 11 / Fluent 2 direction: cool neutral surfaces (`--win-neutral-*`), deep neutral ink (`--tenant-ink`), and Microsoft blue as the default action accent (`--win-blue`, `--tenant-accent`, `--tenant-accent-soft`).
- **Semantic Tokens First:** Use `--paper`, `--paper-muted`, `--background`, `--foreground`, `--card`, `--muted`, `--border`, `--input`, `--primary`, and `--ring` in UI. Do not hardcode raw white, black, or green-tinted surfaces unless a visual asset requires it.
- **Tenant Control (The Brand):** The Tenant may override the root background (`--tenant-bg`) and primary action color (`--tenant-accent`), but the neutral canvas must stay in the Windows-like grayscale family.
- **Universal Accent:** Apply `--tenant-accent` to ALL primary buttons, active tabs, focus rings, and flow connections across ALL modules. Do NOT use module-specific semantic colors (e.g., no purple for forms, no blue for data beyond the universal accent).
- **Module Identity:** Modules (NoroForm, NoroData, NoroFlow) are distinguished strictly by their unique Logo/Iconography in the Header/Sidebar and their distinct layout structures, not by color.

## 3. UI Style: Glass Islands & Hierarchy
- **Floating Blocks:** Avoid flat, bordered grid layouts. Wrap widgets and cards in a Glass Island style using shared tokens (`glass-island`, `--glass-bg`, `--glass-border`, `--shadow-elevation-sm`) instead of raw `bg-white/*` values.
- **Density-Aware Island Radius:** Cards and glass islands must set radius from density tokens, not ad hoc `rounded-*` utilities. Use `--radius-island-comfortable` (14px) for low-density/Zen pages, `--radius-island-default` (12px) for standard pages, `--radius-island-spatial` (10px) for NoroFlow canvas nodes, and `--radius-island-compact` (8px) for high-density data/report surfaces.
- **Base Card API:** Use `Card density="comfortable" | "default" | "spatial" | "compact"` to select page density. `size="sm"` is only for compact internal spacing inside an already selected density.
- **Glass Focus (Active State):** When an element requires focus, elevate it (`-translate-y-1` or `-translate-y-2`), deepen the shadow (`shadow-xl`), and apply an inner glow and border using `var(--tenant-accent)`.

## 4. Module-Specific Density & Vibe
- **NoroForm (Zen / Low Density):** Comfortable density (`h-10` inputs, `Card density="comfortable"`). Generous whitespace and 14px island radius. Centered glass islands minimize cognitive load.
- **NoroData & NoroReport (High Density):** Compact density (`h-8` inputs, `text-xs`, `Card density="compact"`). Use 8px island radius, micro-borders, and grid layouts inside the canvas for maximum data scanning efficiency.
- **NoroFlow (Spatial Blueprint):** Spatial density (`Card density="spatial"`). Canvas background must have a faint dot-grid (`radial-gradient`). Nodes are glass islands with 10px radius, structural precision, sharp orthogonal connection handles, and monospace headers.
- **Platform Dashboards (Standard / Low Density):** Default to comfortable cards for account, auth, landing, and overview pages unless a view is primarily a table, report, or canvas.

## 5. Micro-interactions
- Ensure smooth transitions on all interactive elements (`transition-all duration-300 ease-out`).
- Hover states should slightly increase elevation and shadow to invite interaction, without jumping abruptly.
