# CLAUDE.md

Read `README.md` first. It names the spec, the decisions and the open items.

## Tests

- Before each push run `npm test` on the computer, and write in the pull request that it ran.
- Tests do not run on GitHub. A test workflow there has only `workflow_dispatch` (start by hand): no `push`,
  `pull_request` or `schedule` trigger without Darin's yes.
