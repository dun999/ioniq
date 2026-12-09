# ioniq design

**Matte black, with flat controls.** The app is a matte-black surface. The things you press are flat: a quiet tint, or solid white for the main action. People appear as flat characters (a skeleton, dragon, pigeon, cat, fox, frog, ghost, alien, robot, owl, bear or octopus) on a flat colour, both picked from their address. Only two things carry colour: people, and money coming in.

## Rules

| | |
|---|---|
| Layout | Mobile-first website. On a phone it fills the screen. On a desktop the same column sits in a centred 430 px frame with 40 px corners, set apart by its fill alone (matte black on a `#1c1c1f` page): no outline, ring or glow. No phone mockup or fake status bar. Tab bar, sheets and toasts stay inside the frame (`.screen` is their containing block). |
| Ground and surfaces | `#0a0a0b` ground. `#151517` cards (flat: no border or shadow). `#1d1d20` sheets. Hairlines `rgb(255 255 255 / .075)`, indented to where the text starts. |
| Controls | Flat, dense and professional. Round buttons (`.orb`) are a quiet white tint with a hairline edge; the primary button (`.btn-primary`, `.orb-white`) is solid white. No gloss: no sheen, lensed rim, gradient or drop shadow on controls (the glossy version was rejected as decorative). The floating tab bar keeps its frosted blur (`.glass`): content never sits on it. |
| Colour | White ink with 60 % and 32 % tiers. `#30d158` for money in and success (the check is a flat green disc). `#ff6961` for errors. People get the avatar palette (`#e0784c #d6a23c #4fa36a #3f8bd6 #8a6bd4 #d05f8c #34a39b #9c8a70`). That palette appears in one other place: six flat shapes scattered to the screen's edges when a payment succeeds, the app's one celebratory moment. No brand hue, no gradients behind content. |
| Type | Mona Sans. Width 112 % for figures and titles (`.display`, `.figure`), normal width for reading. Body text is 17 px. Proportional numerals only, because Mona Sans's tabular set switches to a slashed zero. Large amounts set `$` and cents at half size and lighter, the way a cheque does. Minus signs are real minus signs (−). |
| Motion | One deliberate moment, after a payment: the green disc springs in, the tick draws itself with a two-note chime (Web Audio, no files) and a haptic tap, two ripples spread, and the shapes burst out from behind the check to the edges, then drift slowly. Under reduced motion it all appears in place, still. Sheets and the tab pill use stiff springs (520 / 40–46). The keypad has no animation, only a pressed state. Fades and slides take 150–200 ms on `cubic-bezier(.23, 1, .32, 1)`. Never animate width or height. |
| Navigation | iOS 26 pattern. A glass capsule holds the four places (Home, Activity, Assistant, Me). The one action, "Move money", is a separate white glass button beside it. The selected tab gets a lighter glass pill. |
| Trays | Sheets float 8 px in from the screen edges, with corners concentric to the frame's (`--tray-r`: 46 px on a phone, 32 px in the 40 px desktop frame). Each has a title and a close button, and can be swiped down. |
| Copy | Plain words: "Proof of payment", not "tx hash". "Fee: Free". Never "gas" or "wallet". |

## What we removed, and why

The first version used drifting blurred violet, cyan and blue orbs, a blue-to-violet gradient on the main button and in headline text, glass on every surface, pastel gradient avatars, a sparkles icon for AI, Inter, and a slogan with feature chips. Every one of those is listed as a tell of machine-made UI in the anti-slop references below.

## References studied

- Apple HIG, [Materials / Liquid Glass](https://developer.apple.com/design/human-interface-guidelines/materials), [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) and [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars): glass is for controls and navigation only; tab bars are for places, not actions; concentric corners.
- Benji Taylor, [Family Values](https://benji.org/family-values) (the Family wallet): trays instead of full-screen jumps, motion that shows where you came from, delight scaled to how rarely a thing is used.
- Rauno Freiberg, [Invisible Details of Interaction Design](https://rauno.me/craft/interaction-design): interruptible gestures, momentum, no animation on frequent actions.
- Emil Kowalski, [Great Animations](https://emilkowal.ski/ui/great-animations) and [7 Practical Animation Tips](https://emilkowal.ski/ui/7-practical-animation-tips): under 300 ms, ease-out, `scale(.97)` on press, never start from `scale(0)`.
- [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines): 16 px inputs, hit areas, `touch-action`, loading-state timing, proper minus and quote characters.
- Breakdowns of [Mercury](https://blakecrosley.com/guides/design/mercury), [Copilot Money](https://blakecrosley.com/guides/design/copilot-money) and [Linear](https://blakecrosley.com/guides/design/linear): dark-first as positioning, money given its own type treatment, colour kept for data.
- Anti-slop lists: [ux-skill ban list](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list), [Refero anti-AI-slop](https://github.com/referodesign/refero_skill), [Spot the slop](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c).

## Seeing it

From `web/`, with the dev server running on the fork:

```bash
node scripts/seed-demo.mjs .demo-viewer.json sofia                # demo user and friends with payments (local fork only)
node scripts/shoot.mjs /tmp/shots mobile home activity send#review   # headless screenshots
node scripts/shoot.mjs /tmp/shots desktop welcome --signed-out
```
