# Improve the harness

Run this at Deploy, after the review fixes and before the merge. It changes only the harness. If review findings are still open, say so first and leave them to the review fixes.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Read the lessons below, so a mistake from an earlier change counts toward twice.
2. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead. Name any harness file you change in the change's `plan.md`, or the plan files check fails.
3. Remove anything out of date, here too: a lesson a correction or a check now covers.
4. Write this round's mistakes under Lessons, one line each, with the change's branch.
5. Say in docs/STATUS.md what this run changed.
6. Don't commit: the owner commits this round's work with the change.
7. Improve this file, so that the next round makes a better change. Keep this as the last step.

## Lessons

Mistakes seen once and not yet turned into a correction. A second sighting means step 2.

- `dark-mode`: a stale code comment kept saying what the code no longer did (the Chip's Cerulean note).
- `dark-mode`: a test exemption matched more than it meant to (the light-mode contrast sweep matched by color alone).
- `dark-mode`: Prettier failed on a new test file. `npm run format` fixes it, and the Stop hook catches it.
