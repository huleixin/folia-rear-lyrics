# Miuix motion parameter provenance

- Upstream: [compose-miuix-ui/miuix](https://github.com/compose-miuix-ui/miuix)
- Pinned commit: `5acd6ecc63fefdd81686c71989ff90f6944b2497` (2026-12-12)
- License: Apache License 2.0. Full text: [LICENSE](LICENSE).
- Copyright: 2025-2026 compose-miuix-ui contributors.

## What was used

Only numeric motion constants were extracted and adapted into TingYu's own
Compose tokens and components. No Miuix module, component, Gradle/Maven
dependency, or runtime code is included. Exception (third round, 2026-12-12):
the spring-backed overscroll effect is a source-level port under Apache-2.0,
described below.

Source files read:

| Miuix file | Values used |
|---|---|
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/layout/SheetMotion.kt` | Sheet slide `.90 / .38 s`, settle `.85 / .40 s`, scrim 300 ms in / 250 ms out |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/layout/DialogMotion.kt` | Dialog enter `.82 / .30 s`, exit 200 ms |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/anim/MiuixEasing.kt` | `stiffness = (2π / response)^2` conversion |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/anim/DecelerateEasing.kt` | `1 - (1 - t)^3` for factor 1.5 |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/anim/AccelerateEasing.kt` | `t^3` for factor 1.5 |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/utils/SpringUtils.kt` | Overscroll reference: critical damping 1.0, period 0.4 s, cubic damping curve |
| `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/utils/PressFeedback.kt` | Sink press reference: 0.94 scale, `.80 / 600` spring, 160 dp size compensation |
| `miuix-glass/src/commonMain/kotlin/top/yukonga/miuix/kmp/glass/GlassMotion.kt` | Nav indicator `.70 / .40 s` and `.75 / .50 s`, popup enter/exit, popup morph, press springs |
| `miuix-glass/src/commonMain/kotlin/top/yukonga/miuix/kmp/glass/GlassPress.kt` | Glass press scale floor 0.9, 10 dp inset, pressDown `.99 / .15 s`, pressUp `.99 / .30 s` |

## TingYu adaptation

The numeric constants live in
`android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingYuMotion.kt`
under the `Miuix benchmark tokens` section, with per-token source-path
comments. Component wiring:

- `chrome/TyPanelStyle.kt` — bottom sheet slide and scrim timing.
- `chrome/TyPanelHost.kt` — sheet / dialog / anchored-menu progress springs.
- `chrome/LiquidPopup.kt` — anchored popup enter/exit springs and fade timing.
- `chrome/LiquidNavMotion.kt` — bottom navigation indicator spring.
- `chrome/ChromePress.kt` — press-in / press-out springs, scale amplitude unchanged.

TingYu geometry, colors, materials, page structure and component APIs are not
copied from Miuix and remain under the repository's AGPL-3.0 license.

## Overscroll source port (third round)

Two TingYu files are direct source-level derivatives of the pinned Miuix
commit, not just extracted constants:

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingYuOverscrollSpring.kt`
  — port of `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/utils/SpringUtils.kt`.
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingYuOverscroll.kt`
  — port of `miuix-ui/src/commonMain/kotlin/top/yukonga/miuix/kmp/utils/OverscrollFactory.kt`.

Both retain the upstream copyright and SPDX Apache-2.0 header and an explicit
source path/commit comment. Pull-to-refresh and Miuix bottom-sheet globals were
removed because TingYu has its own panel drag and haptic pipeline; the spring
math, damping curve, drag/fling/rebound state machine and `OverscrollFactory`
wiring are unchanged. No Miuix Gradle dependency or component is used.

## Why the full license is kept

Apache-2.0 requires retaining the copyright and license notice when the
licensed work (or a derivative) is distributed. The full upstream license is
kept verbatim in this directory and the repository-wide notice is updated in
`THIRD-PARTY-NOTICES.md`.
