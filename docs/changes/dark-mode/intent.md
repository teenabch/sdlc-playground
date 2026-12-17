# Intent: dark mode

## Problem

Accountable only has a light mode, and some people prefer a dark screen.

## Proposed outcome

A dark mode with a toggle on every page, across every section.

## Constraints

- Light mode stays the default, and the app remembers the choice.
- Light mode looks exactly as it does today, apart from the toggle.
- Colors stay in one place, as tokens, with no scattered overrides.
- Text in dark mode meets the same contrast rules as spec.md.
- Charts, dialogs and messages follow the mode too.
- No new dependencies unless the plan makes the case for one.

## Decisions made with the owner

- The toggle is a button at the foot of the sidebar, below the five sections, so it's on every page and the top bar stays as it is.
- The choice is remembered in this browser's local storage, not in the database. It's applied before the page draws, so a reload never flashes light first, and seed and empty don't touch it.
- Dark surfaces follow the brand skill exactly: a `#04232E` page background, with pure black (`#000000`) panels, cards and dialogs.
- In dark mode only, Negotiation's fill is lifted from Midnight to `#2A7690`, with white text, because Midnight almost disappears on black. Light mode keeps Midnight with Sea Mist text.
- In dark mode, dialogs and the dragged card get a faint Sea Mist glow in place of a shadow, and messages are Sea Mist with Midnight text.
- Light mode must look the same after the colors are moved into tokens. The plan checks this by comparing light-mode screenshots from before and after the change.

## Not in this change

- Following the device's own dark mode setting.
- A layout for phones.

## Success criteria

1. npm run check passes.
2. A new end-to-end test proves that the toggle works and is remembered after a reload.
3. Screenshots of the dashboard and the pipeline in both modes are saved in docs/changes/dark-mode/.
