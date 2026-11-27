# UX Contract

## Product context
Church volunteers record attendance, prepare schedules and lineups, and read songs. Evidence: existing frontend routes, backend/src/routes and the user's requested mobile/fullscreen behavior. No new permissions, database changes, legal copy or billing behavior are part of this UI change.

## Canonical UI Map
| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| Select/Listbox | Native select + input-field | DESIGN.md | platform-owned popup | keyboard and narrow-screen inspection |
| Date | Native date input | Existing forms | platform-owned calendar | responsive inspection |
| Form | Existing form components + input-field | Existing handlers/API validation | create/edit | typecheck and form inspection |
| Scrollbar | frontend/src/index.css | CSS tokens | geometry only | browser computed styles |
| Toast | App.tsx react-hot-toast provider | Existing app | success/error | live status |
| CRUD | Page routes + api modules | backend/src/routes | existing destinations | navigation browser checks |
| Confirmation | ConfirmModal | shared component | neutral/danger | Escape, focus trap and restore |

## Navigation and layout
Keep origin-aware Back to songs / Back to lineup. Fullscreen remains optional and closes to its opening page. Header navigation becomes desktop at 1024px, matching bottom navigation and floating-control offsets. Tabs expose aria-current. Menu supports Escape and closes on route change. Main content has a skip link.

## Data and feedback
Do not infer empty data from a failed library request. Songs, Lineups and Schedules show Retry on load failure. Song search uses local transient query state (existing behavior), debounces remote input, ignores superseded responses and exposes Clear search. Deletion uses a named app-owned confirmation and keeps failures visible for retry. No simulated records ship to production.

## Forms and overlays
Existing submit handlers own required-field validation; noValidate avoids competing browser bubbles. Native inputs/selects remain accepted platform-owned controls. Textareas use content-based sizing where supported and a generous internally scrollable fallback. Save/cancel actions are in normal document flow. Modal confirmations use native dialog for inert background and focus containment; focus Cancel first and restore the trigger. Dark fullscreen has its own bounded scroll area and a separate control row so the menu cannot cover lyrics.

## Migration and verification
This pass repairs shared shell, buttons, fields, confirmation, list errors, and fullscreen geometry. Existing complex attendance and schedule business handlers remain the authority; no claim of a full validation/permission redesign. Verify build, TypeScript, static audit, phone 320/375px, tablet 768px, desktop 1280px and short landscape. Inspect loading/error/empty states and keyboard focus. Device emulation does not replace physical iOS/Android testing.
