// SPDX-License-Identifier: Apache-2.0

/**
 * The help text: every command with its options for `gerrit-axi --help`, and one
 * page per command for `gerrit-axi <command> --help`.
 *
 * An agent reads these before its first call and pays for every line, so the top
 * level is one synopsis per command and what holds for all of them, and a page
 * says only what its synopsis does not. Both list every option a command takes,
 * from `COMMAND_OPTIONS` in args.js; test/axi.test.js holds each page to that
 * catalogue and the top level to a size.
 */

export const USAGE = `gerrit-axi - Gerrit code review for agents. It cannot vote.

usage: gerrit-axi [<command>] [options]     no command: your dashboard

commands, and the options each one takes:
  show <change>...       state and what blocks submit
      [--unresolved | --comments] [--bots | --humans] [--messages <n|all>] [--full] [--fields <a,b|all>]
      --unresolved adds the open comment threads: all there is to do on a change, in one call
  comments <change>...   inline comments [--unresolved] [--bots | --humans] [--full]
  status [mine | <change>... | --query '<q>'] [--limit <n>] [--fields <a,b|all>]
  dashboard [--rows <n>] [--ambient]
  publish --squash | --stack --topic <t> [--reviewer <a,b>] [--branch <b>] [--wip]
      push HEAD's commits for review; run it again for a new patch set
  reply <change> <comment-id> [--resolve] [--body <path>]
  comment <change> --file <path> --line <n> [--body <path>]
  message <change> [--file <path>]
      these three take their text on stdin, or from the file
  ready | wip <change> [--patch-set <n>] [--revision <sha>]
  submit <change>
  watch <change>... [--interval <secs>] [--timeout <secs>] [--since <baseline>]
  auth status
  setup hooks [--remove] | setup config
'gerrit-axi <command> --help' explains one command.

global options: --json --host <h> --user <u> --port <p> --project <p> --rest-base <u> --help --version
Host, user and project come from the origin remote, then GERRIT_HOST, GERRIT_USER, GERRIT_PORT, then the config file.

Output is TOON cut to what the next step needs: what is absent is null, empty or
at its default. --json is the complete record. A failure is a record with
ok: false on stdout. Exit codes: 0 success, 1 other error, 2 usage, 3 configuration,
4 authentication, 5 transport, 6 watch timeout.`;

const GLOBALS = 'global options: see gerrit-axi --help';

/**
 * One page per command, keyed as `COMMAND_OPTIONS` is.
 *
 * @type {Record<string, string>}
 */
export const COMMAND_HELP = {
  dashboard: `gerrit-axi dashboard - your open changes by section; also what a bare gerrit-axi prints

usage: gerrit-axi [dashboard] [options]

options:
  --rows <n>              rows shown per section (default 10, max 100)
  --ambient               what a session-start hook prints: counts only, asked of
                          the server only in a Gerrit checkout; always exit 0

${GLOBALS}

examples:
  gerrit-axi
  gerrit-axi --rows 25
  gerrit-axi dashboard --ambient`,
  status: `gerrit-axi status - one short row per change

usage: gerrit-axi status [mine | <change>... | --query '<query>'] [options]

With no argument: the changes awaiting your attention. mine: your open changes.

options:
  --query '<query>'       any Gerrit query, as one argument; negate with NOT
  --limit <n>             maximum changes to fetch (default 100)
  --fields <a,b>          add to change, subject, status, submit: project, branch,
                          topic, owner, wip, submittable, blocked_on, patch_set,
                          revision, ref, updated, created, url; the labels or
                          votes table; or all

${GLOBALS}

examples:
  gerrit-axi status mine --fields owner,blocked_on
  gerrit-axi status --query 'status:open project:<project>' --limit 20`,
  show: `gerrit-axi show - where each change stands, and what blocks its submit

usage: gerrit-axi show <change>... [options]

By default: the change, each blocking label with who voted what on it, and the
parents it depends on. A parent whose current is not true has been replaced:
rebase onto its current patch set.

options:
  --unresolved            add the comment threads still open, each one whole
  --comments              add every inline comment
  --bots | --humans       of those comments, only / never machine-generated
  --messages <n|all>      add the newest n cover messages, or all
  --full                  whole bodies; without it each is cut at 1000 characters
  --fields <a,b>          add project, branch, topic, owner, wip, submittable,
                          blocked_on, revision, ref, updated, created, url; the
                          labels, votes, depends_on or needed_by table; or all

${GLOBALS}

examples:
  gerrit-axi show 12345 --unresolved
  gerrit-axi show 12345 12346 --messages 3 --fields url,votes`,
  comments: `gerrit-axi comments - the inline review comments on every change named

usage: gerrit-axi comments <change>... [options]

options:
  --unresolved            only the threads still open, each one whole
  --bots | --humans       only / never machine-generated (default: both)
  --full                  whole bodies; without it each is cut at 1000 characters

The id column is what gerrit-axi reply takes.

${GLOBALS}

examples:
  gerrit-axi comments 12345 --humans --unresolved
  gerrit-axi comments 12345 12346`,
  auth: `gerrit-axi auth - whether the stored credential still works

usage: gerrit-axi auth [status]

Signing in or out is 'gerrit auth login' and 'gerrit auth logout', for a person.

${GLOBALS}

examples:
  gerrit-axi auth status
  gerrit-axi auth status --json`,
  ready: `gerrit-axi ready - activate a work-in-progress change without a new patch set

usage: gerrit-axi ready <change> [--patch-set <n>] [--revision <sha>]

Takes one change and needs the stored HTTP token. A change that is already active
succeeds without a write; a closed one is refused.

options:
  --patch-set <n>         refuse unless this is the current patch set
  --revision <sha>        refuse unless this full commit ID is current

${GLOBALS}

examples:
  gerrit-axi ready 12345
  gerrit-axi ready 12345 --patch-set 2`,
  wip: `gerrit-axi wip - mark an open change work in progress without a new patch set

usage: gerrit-axi wip <change> [--patch-set <n>] [--revision <sha>]

Takes one change and needs the stored HTTP token. A change that is already work in
progress succeeds without a write; a closed one is refused.

options:
  --patch-set <n>         refuse unless this is the current patch set
  --revision <sha>        refuse unless this full commit ID is current

${GLOBALS}

examples:
  gerrit-axi wip 12345
  gerrit-axi wip 12345 --patch-set 2`,
  publish: `gerrit-axi publish - push the commits on HEAD for review, as changes

usage: gerrit-axi publish --squash [options]
       gerrit-axi publish --stack --topic <t> [options]

options:
  --squash                the commits become one change
  --stack                 each commit becomes its own change
  --topic <t>             the topic a stack shares (required with --stack only)
  --reviewer <a,b>        ask these emails or usernames to review; may be repeated
  --branch <b>            propose against this branch (default: the server's default)
  --wip                   publish as work in progress

Run it again after new commits for a new patch set of the same change: a
Change-Id a commit carries is never altered. A commit without one gets one, which
rewrites its message on the local branch. notes and server_messages appear only
when something needs your attention.

${GLOBALS}

examples:
  gerrit-axi publish --squash --reviewer ada@example.com
  gerrit-axi publish --stack --topic retry-backoff`,
  submit: `gerrit-axi submit - ask the server to submit one change

usage: gerrit-axi submit <change>

The server decides, and submits whatever must go with it. A refusal is in its own
words. A change already merged is a success with already_merged: true.

${GLOBALS}

examples:
  gerrit-axi submit 12345
  gerrit-axi submit 12345 --json`,
  message: `gerrit-axi message - post one change-level message on the current patch set

usage: gerrit-axi message <change> [--file <path>]

options:
  --file <path>           read the text from this file instead of stdin

${GLOBALS}

examples:
  echo 'Rebased onto the fix; ready for another look.' | gerrit-axi message 12345
  gerrit-axi message 12345 --file reply.txt`,
  comment: `gerrit-axi comment - open one unresolved comment thread on a line of the current patch set

usage: gerrit-axi comment <change> --file <path> --line <n> [--body <path>]

options:
  --file <path>           the file, as the patch set lists it (required)
  --line <n>              the line of that file, 1 or more (required)
  --body <path>           read the text from this file instead of stdin

A file or line the patch set does not have is refused before anything is written.

${GLOBALS}

examples:
  echo 'This is read before it is set.' | gerrit-axi comment 12345 --file src/Main.java --line 18
  gerrit-axi comment 12345 --file src/Main.java --line 18 --body note.md`,
  reply: `gerrit-axi reply - reply inside the thread of an existing inline comment

usage: gerrit-axi reply <change> <comment-id> [--resolve] [--body <path>]

<comment-id> is the id column of gerrit-axi comments.

options:
  --resolve               mark the thread resolved; without it the thread keeps
                          its state
  --body <path>           read the text from this file instead of stdin

${GLOBALS}

examples:
  echo 'Fixed in patch set 3.' | gerrit-axi reply 12345 5f1d2c3b_9a8b7c6d --resolve
  gerrit-axi reply 12345 5f1d2c3b_9a8b7c6d --body answer.md`,
  watch: `gerrit-axi watch - wait until something changes on any change named, then say what

usage: gerrit-axi watch <change>... [options]

It blocks until a vote, patch set, message, inline comment or status changes, so
run it in the background. Exit 0 with what changed and by whom; exit 6 when
--timeout passed with nothing changed.

options:
  --interval <secs>       seconds between polls (default 60, at least 15)
  --timeout <secs>        give up after this long (default: never)
  --since <baseline>      start from an earlier record's baseline, or a file
                          holding it, so nothing in between is missed

${GLOBALS}

examples:
  gerrit-axi watch 12345 --timeout 3600
  gerrit-axi watch 12345 12346 --since last.baseline`,
  setup: `gerrit-axi setup - opt in to session integration, in your own user config

usage: gerrit-axi setup hooks [--remove]
       gerrit-axi setup config

hooks registers a session-start summary for Claude Code, Codex and OpenCode;
repeating it changes nothing, or repairs a moved binary. config saves this
checkout's host, port and user, and never overwrites a config file. Nothing is
written to an agent's configuration unless you run this.

options:
  --remove                with hooks: take out only gerrit-axi's own hooks

${GLOBALS}

examples:
  gerrit-axi setup hooks
  gerrit-axi setup config`,
};
