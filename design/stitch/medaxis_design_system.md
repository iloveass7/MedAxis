---
name: "MedAxis Design System"
description: "Atmospheric periwinkle-lavender healthcare & diagnostic platform design system with persistent left-rail navigation and 7 distinct role accents."
---

## Overview

MedAxis is a multi-branch healthcare and diagnostic center platform designed for clarity under clinical pressure. It pairs an airy **periwinkle-ice atmospheric canvas** (`#CFD8EC`) with deep sapphire-cobalt radial clouds and **frosted white glass surfaces** (inspired by modern glassmorphic healthcare interfaces), anchored by a **floating frosted-glass left navigation rail** on every authenticated workspace.

The visual language balances **clinical precision** with **serene minimalism**: crisp white elevated cards float above the soft atmospheric backdrop, tabular numerals keep serial queues, lab versions, and BDT ledgers scannable, and each of the seven platform roles carries its own unmistakable color signature.

- **Audience:** Patients, Doctors, Receptionists, Lab Technicians, Pathologists (Report Approvers), Finance Staff, and Branch Admins across multi-branch diagnostic centers (Asia/Dhaka, BDT).
- **Style:** Airy Periwinkle Glassmorphism + Crisp Clinical Minimalism. Light mode primary canvas with a floating frosted-glass left sidebar (`#F4F7FD`).

## Colors

The palette anchors on sapphire-cobalt (`#2554C7`) and midnight charcoal (`#1C212E`) over an airy periwinkle-ice canvas (`#CFD8EC`), paired with seven distinct role-identity colors so staff and patients immediately recognize their active workspace.

- **Atmospheric Canvas (`canvas-bg`):** `#CFD8EC` with diffused `#2B4C9B` sapphire and `#8CA6E8` periwinkle radial clouds on every page, including Landing and Login.
- **Floating Left Navigation Rail (`sidebar-bg`):** Frosted ice-white `#F4F7FD` with crisp `#181E2E` ink and elevated white active pills.
- **7 Role Accents:** Patient (Sapphire `#2554C7`), Doctor (Teal `#0D9488`), Receptionist (Indigo `#4F46E5`), Lab Tech (Amber `#B45309`), Report Approver (Rose `#BE123C`), Finance (Cerulean `#0369A1`), Admin (Charcoal `#1C212E`).

```yaml
colors:
  canvas-bg: "#CFD8EC"
  canvas-orb-primary: "#2B4C9B"
  canvas-orb-secondary: "#8CA6E8"
  sidebar-bg: "#F4F7FD"
  sidebar-surface: "#E4ECFA"
  sidebar-text: "#181E2E"
  sidebar-muted: "#55607A"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  role-patient: "#2554C7"
  on-role-patient: "#FFFFFF"
  role-patient-bg: "#EFF6FF"
  role-doctor: "#0D9488"
  on-role-doctor: "#1D1D1D"
  role-doctor-bg: "#F0FDFA"
  role-reception: "#4F46E5"
  on-role-reception: "#FFFFFF"
  role-reception-bg: "#EEF2FF"
  role-lab: "#B45309"
  on-role-lab: "#FFFFFF"
  role-lab-bg: "#FFFBEB"
  role-approver: "#BE123C"
  on-role-approver: "#FFFFFF"
  role-approver-bg: "#FFF1F2"
  role-finance: "#0369A1"
  on-role-finance: "#FFFFFF"
  role-finance-bg: "#F0F9FF"
  role-admin: "#1C212E"
  on-role-admin: "#FFFFFF"
  role-admin-bg: "#E2E8F0"
  light:
    primary: "#2554C7"
    on-primary: "#FFFFFF"
    primary-container: "#1E429F"
    on-primary-container: "#FFFFFF"
    secondary: "#55607A"
    on-secondary: "#FFFFFF"
    secondary-container: "#E4ECFA"
    on-secondary-container: "#181E2E"
    tertiary: "#1C212E"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#E2E8F0"
    on-tertiary-container: "#1C212E"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#CFD8EC"
    on-background: "#181E2E"
    surface: "#F8FAFF"
    surface-dim: "#D5DDF0"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5FC"
    surface-container: "#E8EEF9"
    surface-container-high: "#DFE7F6"
    surface-container-highest: "#D6E0F2"
    on-surface: "#181E2E"
    surface-variant: "#E1E7F5"
    on-surface-variant: "#47516B"
    outline: "#757F99"
    outline-variant: "#C7D1E6"
    inverse-surface: "#1C212E"
    inverse-on-surface: "#F8FAFF"
    inverse-primary: "#B4C7FF"
  dark:
    primary: "#BAC3FF"
    on-primary: "#00218D"
    primary-container: "#2D46B9"
    on-primary-container: "#FFFFFF"
    secondary: "#BCC4F7"
    on-secondary: "#252D57"
    secondary-container: "#3E4672"
    on-secondary-container: "#DEE1FF"
    tertiary: "#FFB694"
    on-tertiary: "#571F00"
    tertiary-container: "#8E3700"
    on-tertiary-container: "#FFDBCC"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#12131A"
    on-background: "#E3E1EB"
    surface: "#12131A"
    surface-dim: "#12131A"
    surface-bright: "#383940"
    surface-container-lowest: "#0D0E15"
    surface-container-low: "#1A1B22"
    surface-container: "#1E1F26"
    surface-container-high: "#292931"
    surface-container-highest: "#34343C"
    on-surface: "#E3E1EB"
    surface-variant: "#444653"
    on-surface-variant: "#C5C5D6"
    outline: "#8F909F"
    outline-variant: "#444653"
    inverse-surface: "#E3E1EB"
    inverse-on-surface: "#2F3037"
    inverse-primary: "#3B53C6"
```

## Typography

**Red Hat Display** brings geometric authority to clinical headings and serial numbers; **Commissioner** delivers warm, highly legible humanist body copy; **Source Code Pro** formats patient codes, barcodes, BDT currency figures, and audit IDs with tabular precision.

```yaml
typography:
  display-lg:
    fontFamily: "Red Hat Display"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Red Hat Display"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Red Hat Display"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Red Hat Display"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Red Hat Display"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Commissioner"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first 1280px+ workspace anchored by a **240px fixed-width left navigation rail** (`<aside>`) and a fluid main content area (`1fr`) with generous `24px`–`32px` padding over the periwinkle atmospheric backdrop. No top navigation bar is used; global actions, branch selector, and active role badge live cleanly in the left rail and contextual page header.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 28px
```

## Elevation & Depth

Tonal layering over an atmospheric canvas. Cards use pure white or translucent frosted white (`bg-light-surface-container-lowest/90 backdrop-blur-md`) with subtle `1px` `outline-variant/40` borders and soft ambient indigo-tinted shadows (`0 8px 30px rgba(9, 43, 162, 0.06)`). Interactive elements lift subtly on hover without heavy drop shadows.

## Shapes

Generous, friendly clinical geometry: `20px` (`xl`) for primary dashboard cards and auth containers, `14px` (`lg`) for nested sub-cards and sidebar active pills, `10px` (`md`) for buttons and form inputs, and `9999px` (`full`) for role badges, serial pills, and avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Crisp, calm transitions that respect clinical focus. Button and tab states respond within `120ms`, while drawers and modal panels enter smoothly over `220ms` using deceleration curves. No decorative looping animations.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Clear, reassuring, and operational. Patients see plain-language wait estimates ("~18 min estimated wait · 3 ahead"); staff see exact database-backed states (`CHECKED_IN`, `RESULT_ENTERED`, `APPROVED`).
- **Capitalisation:** Sentence case for headings, buttons, and table headers; uppercase monospace or pill tags only for short status/role codes.
- **Numbers, dates, and units:** All currency in **BDT (৳)** with `tabular-nums`, times in **Asia/Dhaka** (`10:30 AM`), and serial numbers zero-padded (`#04`, `#12`).
- **Do's and Don'ts:**
  - **Do** render the periwinkle-lavender atmospheric orb background on every single page.
  - **Do** keep all primary navigation in the left sidebar (`<aside>`), never a top bar.
  - **Do** give each of the 7 roles its distinct `role-*` color token.
  - **Do** keep the Login page clean and minimal with an explicit Create Account option.
  - **Don't** show unapproved lab reports to patients or expose medical details in notification logs.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
