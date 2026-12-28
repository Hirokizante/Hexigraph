# GitHub Issues

Use `gh` in this checkout for issues and specs. Before the first issue creation in a session, run `gh repo view --json nameWithOwner`. If the target differs from `Hirokizante/Hexigraph`, confirm it with the user first.

## Working with issues

- Publish with `gh issue create --title "..." --body-file -`. Supply Markdown on stdin.
- Fetch a ticket with `gh issue view <n> --json number,title,body,labels,comments,state`.
- List open tickets with `gh issue list --state open`. Filter with `--label` as needed.
- Change labels with `gh issue edit <n> --add-label "..." --remove-label "..."`.
- Explain the resolution with `gh issue comment <n> --body "..."` before running `gh issue close <n>`.

## Relationships

Use `--parent <parent>` and `--blocked-by <n>,<n>` when creating issues. For existing issues, use `gh issue edit <parent> --add-sub-issue <child>` and `gh issue edit <child> --add-blocked-by <blocker>`. Work can start when all blockers are closed.

If native links are unavailable, put `Part of #<parent>` and `Blocked by: #<n>, #<n>` at the top of the child and list it in the parent's task list.

## Pull requests

**PRs as a request surface: no.**

Exclude external PRs from routine triage. For an explicitly named PR, use `gh pr view <n>`, `gh pr view <n> --comments` and `gh pr diff <n>`. For an ambiguous number, try `gh pr view` first, then `gh issue view`.

## Wayfinder

Use one `wayfinder:map` issue with Notes, Decisions so far and Fog sections. Label child issues `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task`. In map order, choose the first open, unassigned child with no open blockers. Claim it with `gh issue edit <n> --add-assignee @me` as the first write. Comment with the answer, close the child and add a summary and link under Decisions so far.
