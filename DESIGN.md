---
version: alpha
name: FGFT Church App
description: A calm, readable service desk for church volunteers and musicians.
colors:
  primary: '#0B1957'
  background: '#F4F6FA'
  surface: '#FFFFFF'
  tint: '#E9EEF8'
  border: '#D8DFEB'
  muted: '#53627A'
typography:
  sans:
    fontFamily: 'Inter, system-ui, sans-serif'
  mono:
    fontFamily: 'ui-monospace, monospace'
rounded:
  DEFAULT: '0.75rem'
spacing:
  page-max: '72rem'
  section-gap: '1.5rem'
components:
  button:
    height: '44px'
  card:
    rounded: '12px'
---

## Overview
An operational church app, used on phones during services and on larger screens for preparation. Preserve the FGFT logo, navy identity, real congregation photography and existing tasks. The signature is the navy service navigation with clearly framed white working surfaces; avoid pink-on-cream fields, decorative dashboards, and competing floating bars.
English UI; existing Philippine dates remain unchanged. No Japan-specific scope.
Runtime source of truth: CSS variables in frontend/src/index.css; Tailwind maps semantic names to those variables. This document mirrors that source. Fullscreen lyrics intentionally retain a dark stage-reading surface and monospace chord notation.

## Colors
Navy identifies navigation and primary actions. White working surfaces sit above a cool pale background. Muted text must remain readable; borders distinguish inputs from cards. Red is reserved for destructive actions and errors.

## Typography
Inter/system sans for application text, at medium weight for body readability; headings and form labels use stronger weights. Regular Arial labels keep chord names clear without appearing heavy, while aligned lyric rows stay monospace at their normal weight. Print previews and printed pages share the same typography weights at every screen size; preview sheets scale proportionally to fit. Page numbers sit in the bottom-right footer on every sheet. Forms use at least 16px input text on phones to avoid focus zoom. Long titles wrap instead of being lost to ellipses.

## Layout
Centered 72rem shell; narrower existing forms remain narrow. Mobile and tablet navigation below 1024px uses a compact header, a vertical menu, and a five-destination bottom bar. The mobile theme control sits beside the menu button. Detail pages hide the bottom bar after inactivity and provide a clear reveal action. Safe-area-aware shared bottom offsets keep floating controls above navigation. Add/edit flows use centered desktop dialogs and full-screen phone/tablet dialogs with a fixed title/close row and sticky save actions. Tables own horizontal scrolling, never the entire page. Minimum target 44px for buttons.

## Elevation & Depth
Cards use borders rather than decorative shadow. Overlays alone receive a soft shadow. No hover scaling on navigation.

## Shapes
12px cards, 8px controls, consistent line icons. Keep the circular church logo.

## Components
Shared buttons provide hover, focus, pressed, disabled and busy states. Native select/date popups are intentional for phone accessibility. AppDialog owns add/edit flows, focus containment and restoration; nested editors save into the parent draft until the parent form is submitted. ConfirmModal owns destructive confirmations. The light/night theme follows the device until a user choice is stored. Offline status uses a short toast; the service worker and saved song/lineup library remain available without a permanent banner. Shared chord-sheet rendering supports legacy chord-over-lyric text and inline `[G]` anchors without changing the stored `SongSection.content` string contract.
Reduced-motion preferences disable decorative animations. Scrollbars remain visible with semantic color tokens and system colors in high contrast.

## Do's and Don'ts
- Preserve song navigation, transposition and saved content.
- Use shared primitives for equivalent actions.
- Keep dialog save actions visible without hiding form fields.
- Do not hide overflow to conceal unreadable lyrics or long names.
