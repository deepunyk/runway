# Mobile plan (from the Fable review)

Gate phone layout on `(max-width: 760px), (pointer: coarse)` with a `useIsPhone()` hook.

## Layout
- **Top HUD:** one 44px strip. Stage/chapter chip and progress on the left, cash and runway on the right. Tap opens Stats. Drop the company name.
- **Office tabs:** one horizontally scrolling chip row. In landscape, a single current-office chip opens a picker.
- **Bottom tab bar** (56px plus safe area): Build, Hire, Inbox (badge), More, and a wide End month. The More sheet holds Team, Market, Stats, founder focus and the menu items. In landscape this becomes a left vertical rail.
- **Panels:** bottom sheets with a sticky title, a 44px close button, `max-height: 88dvh`, internal scroll, and swipe-down or backdrop tap to close. Grids become one column.
- **Build mode:** the sheet collapses to a chip row. Tapping a room drops the ghost at the centre of the screen. Tap a tile to move it, then Place or Cancel on a floating bar. Invalid spots show red and disable Place.
- **Decisions:** the dialog becomes a bottom sheet above the tab bar. Tap skips the typing. Choices are full-width buttons of at least 48px, with no arrow-key hints.
- **Instead of hover:** first tap selects and shows a name chip with Open; second tap opens. A "!" opens directly. Show the End month reason as text, not a tooltip.

## Already delegated (Codex, sg-mobile worktree)
Pinch zoom, tap/drag thresholds, long-press labels, touch build preview plus confirm, camera clamp, keep zoom on resize, HUD insets via `bridge.insets`, double-tap refit, pause when hidden, PWA manifest/icons/service worker, viewport-fit.

## Left for after the career UI lands
1. `index.css`: safe-area variables, `dvh`, phone HUD, tab bar and sheets.
2. `World.tsx`: `HudStrip`, tab bar, More sheet, office chip row, landscape rail. Measure the HUD with a ResizeObserver and set `bridge.insets`.
3. `PanelShell`, `Modal` and `DialogBox` as bottom sheets.
4. `BuildBar` touch flow using `bridge.onPreview` / `bridge.confirmPlace`.
5. One-column grids, 44px targets, touch wording ("tap" not "click", no Esc).
6. Export and import via the Share API in standalone mode; Capacitor later (Android back button closes sheets).
