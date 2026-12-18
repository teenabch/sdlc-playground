# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't.
- **Matches spec.md and the change's plan.md:** the change does what `docs/spec.md` and `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra. `npm run check` already fails on a changed file the plan doesn't name, so spend this pass on the other direction: each test the plan's Proof names exists and checks what its row says.
- **Described by spec.md:** flag any code the change adds or alters whose behavior `docs/spec.md` doesn't describe.
- **Follows STANDARDS.md:** the change keeps to the coding standards in `docs/STANDARDS.md`.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. Report at most five per review.