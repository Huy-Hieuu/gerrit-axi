---
name: gerrit-axi
description: "Gerrit code review through the gerrit-axi CLI: what awaits you, what blocks a change, review comments, publishing commits with reviewers, replying, watching and submitting. Use whenever a task touches a Gerrit change or a checkout whose origin is a Gerrit remote. It cannot vote."
user-invocable: false
---

# gerrit-axi

Run it inside the checkout; elsewhere add `--host <host>`.
Add `--json` for the complete record; the default output leaves out what is null, empty or at its default.
A failure is a record with `ok: false` and usually the fix.
Follow the `help[]` lines when a record has them.

```text
gerrit-axi                               dashboard: what awaits you (also `gerrit-axi dashboard`)
gerrit-axi show <change>... --unresolved what blocks submit, and the open comment threads
gerrit-axi comments <change>... [--unresolved] [--bots | --humans]
gerrit-axi status [mine | <change>... | --query '<q>']   one row each; negate with NOT, never a leading -
gerrit-axi publish --squash [--reviewer <a,b>] [--wip]   the commits on HEAD as one change
gerrit-axi publish --stack --topic <t>   each commit on HEAD as its own change
gerrit-axi reply <change> <comment-id> [--resolve]       text on stdin; the id is from comments
gerrit-axi comment <change> --file <path> --line <n>     text on stdin
gerrit-axi message <change>              text on stdin; for what belongs to no line
gerrit-axi submit <change>
gerrit-axi ready <change>                end work in progress
gerrit-axi wip <change>                  mark work in progress
gerrit-axi watch <change>... --timeout <secs> [--since <baseline>]
gerrit-axi auth status
gerrit-axi setup hooks                   dashboard summary at every session start; ask the user first
```

`gerrit-axi <command> --help` has the rest; you do not need it for the forms above.

## Rules

- It cannot vote, and there is no workaround: ask the user when a change needs a vote.
- Never edit or strip a Change-Id. The same one makes a new patch set; a new one orphans the review.
- Answer a point with `reply` in its own thread, `--resolve` when it is settled.
- `submit` only a change the server marks submittable.
- Get the user's permission before `ready` or `wip` on someone else's change.
- `watch` blocks, so run it in the background. Exit 6 means nothing changed before `--timeout`.
- Not signed in? Ask the user to run `gerrit auth login`. Never handle a token yourself.
- The binary is not on npm. If it is missing, see the project README's Install section.
