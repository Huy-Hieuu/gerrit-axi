// SPDX-License-Identifier: Apache-2.0

/**
 * The default output: what a caller needs for its next step, cut from the
 * complete document an operation built.
 *
 * An agent pays for every token it reads, so TOON leaves out what says nothing
 * (a null, an empty table, a flag at its default), what the caller already knows
 * (its own command, the host, the commit it pushed) and what only a program
 * compares (timestamps, full object names, refs). `--json` never comes through
 * here: it is the complete document, always.
 *
 * What is never cut: a failure, a label that blocks a submit, a change the
 * server did not return, a parent that has been replaced, and anything a write
 * did other than what was asked. Where such a fact exists its key appears, so an
 * absent key means there is nothing to report, not that something was withheld.
 */

import { showFields } from './args.js';
import { pickFields } from './records.js';

/** @typedef {Record<string, any>} Row */

/** @type {Record<string, (document: Row, args: import('./args.js').ParsedArgs) => Row>} */
const COMPACT = {
  dashboard: compactDashboard,
  status: compactStatus,
  show: compactShow,
  comments: compactComments,
  publish: compactPublish,
  watch: compactWatch,
  ready: (d) => ({ ...pick(d, ['change', 'patch_set', 'wip']), ...onlyTrue(d, ['already_ready']) }),
  wip: (d) => ({ ...pick(d, ['change', 'patch_set', 'wip']), ...onlyTrue(d, ['already_wip']) }),
  submit: (d) => ({ ...pick(d, ['change', 'status']), ...onlyTrue(d, ['already_merged']), ...helpOf(d) }),
  message: (d) => pick(d, ['change', 'patch_set']),
  comment: (d) => pick(d, ['change', 'patch_set']),
  reply: (d) => pick(d, ['change', 'patch_set', 'unresolved']),
};

/**
 * @param {Row} document  the complete document, which is left as it was
 * @param {string} op
 * @param {import('./args.js').ParsedArgs} args
 * @returns {Row}
 */
export function compact(document, op, args) {
  // The ambient view is a dashboard with its own, already minimal, document.
  const project = document.op === undefined ? undefined : COMPACT[op];
  return project ? project(document, args) : withoutNulls(document);
}

/** @param {Row} d */
function compactDashboard(d) {
  return {
    ...pick(d, ['bin', 'description', 'total']),
    // A section cut short is named in help[], with the command for the rest.
    sections: d.sections.map((/** @type {Row} */ s) => pick(s, ['section', 'count'])),
    ...nonEmpty({ entries: d.entries }),
    ...helpOf(d),
  };
}

/** @param {Row} d */
function compactStatus(d) {
  const { ok, op, count, more, ...rest } = d; // `more` is a line of help[] when true
  return { ...zero(d), ...rest };
}

/**
 * @param {Row} d
 * @param {import('./args.js').ParsedArgs} args
 */
function compactShow(d, args) {
  const { columns, tables } = showFields(args.flags['--fields']);
  const single = d.changes.length + d.missing.length === 1;
  if (d.changes.some((/** @type {Row} */ c) => c.wip)) columns.add('wip');

  const blocking = d.labels
    .filter((/** @type {Row} */ l) => l.blocking)
    .map((/** @type {Row} */ l) => ({ change: l.change, label: l.label, status: l.status, votes: votesOn(d.votes, l) }));
  const unexplained = d.changes.filter((/** @type {Row} */ c) => c.status === 'NEW' && !c.submittable
    && !blocking.some((/** @type {Row} */ b) => b.change === c.change));
  const parents = d.depends_on.map((/** @type {Row} */ p) => pick(p, ['change', 'related', 'current']));

  return {
    ...nonEmpty({ missing: d.missing }),
    changes: d.changes.map((/** @type {Row} */ c) => pickFields(c, columns)),
    ...nonEmpty({
      blocking: table(blocking, { change: !single }),
      rule_errors: d.rule_errors,
      notes: unexplained.map((/** @type {Row} */ c) => `${c.change}: not submittable, and the server names no blocking label`),
      // A parent the server did not call current has been replaced, or may have been.
      depends_on: tables.has('depends_on') ? [] : table(parents, {
        change: !single, current: parents.some((/** @type {Row} */ p) => p.current !== true),
      }),
    }),
    // A table asked for by name is there even when it is empty.
    ...pick(d, ['labels', 'votes', 'depends_on', 'needed_by'].filter((name) => tables.has(name))),
    ...(d.messages ? { messages: messageTable(d.messages, single) } : {}),
    ...(d.comments ? { comments: commentTable(d.comments, single, args) } : {}),
    ...helpOf(d),
  };
}

/**
 * @param {Row} d
 * @param {import('./args.js').ParsedArgs} args
 */
function compactComments(d, args) {
  return { ...zero(d), comments: commentTable(d.comments, args.positional.length === 1, args), ...helpOf(d) };
}

/**
 * One change is four lines; a stack is a table. Everything after that is there
 * only because something needs saying about the publish.
 *
 * @param {Row} d
 */
function compactPublish(d) {
  const server = new Map(d.changes.map((/** @type {Row} */ c) => [c.change, c]));
  const rows = d.published.map((/** @type {Row} */ p) => {
    const c = server.get(p.change);
    return {
      change: p.change, patch_set: p.patch_set, subject: p.subject, wip: c?.wip ?? null, status: c?.status ?? null, url: c?.url ?? null,
    };
  });
  const show = {
    subject: rows.length > 1,
    wip: rows.some((/** @type {Row} */ r) => r.wip === true),
    status: rows.some((/** @type {Row} */ r) => r.status !== null && r.status !== 'NEW'),
  };
  const notes = [
    ...(d.new_patch_sets ? [] : ['no new patch set: the server already held every commit']),
    ...(d.rewritten_from === null ? [] : ['a Change-Id was added to a commit message, so local HEAD was rewritten']),
    ...d.published.filter((/** @type {Row} */ p) => p.change === null)
      .map((/** @type {Row} */ p) => `the server returned no change for ${p.change_id} (${p.subject})`),
    ...d.published.filter((/** @type {Row} */ p) => p.current === false)
      .map((/** @type {Row} */ p) => `${p.change}: the commit pushed is not its current patch set`),
    ...(d.left_behind_warning ? [d.left_behind_warning] : []),
  ];
  const behind = sharedUrl(d.left_behind ?? []);
  return {
    ...(rows.length === 1 ? withoutNulls(table(rows, show)[0]) : (({ url, rows: published }) => ({
      ...(url ? { url } : {}), published: table(published, show),
    }))(sharedUrl(rows))),
    ...nonEmpty({
      notes,
      reviewers_unconfirmed: d.reviewers_unconfirmed,
      server_messages: d.server_messages,
      left_behind: behind.rows,
    }),
    ...helpOf(d),
  };
}

/** @param {Row} d */
function compactWatch(d) {
  const { url, rows } = sharedUrl(d.changes);
  return {
    changed: d.changed,
    baseline: d.baseline,
    ...(url ? { url } : {}),
    ...nonEmpty({ changes: table(rows), deltas: table(d.deltas) }),
    ...helpOf(d),
  };
}

/**
 * Who voted what on a blocking label. The account the server credits stands in
 * when it cast no vote this patch set, and nobody at all is said outright.
 *
 * @param {Row[]} votes
 * @param {Row} label
 * @returns {string}
 */
function votesOn(votes, label) {
  const cast = votes.filter((v) => v.change === label.change && v.label === label.label && v.value !== 0)
    .map((v) => `${v.by ?? 'unknown'} ${v.value > 0 ? '+' : ''}${v.value}`);
  return cast.join(' ') || label.by || 'none';
}

/**
 * @param {Row[]} rows
 * @param {boolean} single
 * @param {import('./args.js').ParsedArgs} args
 */
function commentTable(rows, single, args) {
  const cut = rows.some((r) => r.truncated);
  return table(rows, {
    change: !single,
    bot: rows.some((r) => r.bot),
    bot_kind: false,
    // Under --unresolved every thread listed is open, whatever one comment in it says.
    unresolved: args.flags['--unresolved'] !== true,
    updated: false,
    chars: cut,
    truncated: cut,
  });
}

/**
 * @param {Row[]} rows
 * @param {boolean} single
 */
function messageTable(rows, single) {
  const cut = rows.some((r) => r.truncated);
  // The URLs are in the text, except where the text was cut.
  return table(rows, { change: !single, at: false, urls: cut, chars: cut, truncated: cut });
}

/**
 * The rows without the columns `show` turns off, nor any that is null on every
 * row and not turned on.
 *
 * @param {Row[]} rows
 * @param {Record<string, boolean>} [show]
 * @returns {Row[]}
 */
function table(rows, show = {}) {
  const keep = Object.keys(rows[0] ?? {})
    .filter((key) => show[key] ?? rows.some((row) => row[key] !== null));
  return rows.map((row) => pick(row, keep));
}

/**
 * Rows whose URLs differ only in the change number carry them once, as one URL
 * with `<change>` in its place. Any other rows keep the column.
 *
 * @param {Row[]} rows
 * @returns {{url: string|null, rows: Row[]}}
 */
function sharedUrl(rows) {
  const templates = new Set(rows.map((row) => (
    typeof row.url === 'string' && row.url.endsWith(`/${row.change}`)
      ? row.url.slice(0, -String(row.change).length) : null)));
  const [prefix] = templates;
  if (rows.length < 2 || templates.size !== 1 || !prefix) return { url: null, rows };
  return { url: `${prefix}<change>`, rows: rows.map(({ url, ...row }) => row) };
}

/** An empty list is stated as a count, not left to an empty table. @param {Row} d */
function zero(d) {
  return d.count === 0 ? { count: 0 } : {};
}

/** @param {Row} d @param {readonly string[]} keys */
function pick(d, keys) {
  return Object.fromEntries(keys.filter((key) => key in d).map((key) => [key, d[key]]));
}

/** @param {Row} d @param {readonly string[]} keys */
function onlyTrue(d, keys) {
  return pick(d, keys.filter((key) => d[key] === true));
}

/** @param {Record<string, unknown[]|undefined>} tables */
function nonEmpty(tables) {
  return Object.fromEntries(Object.entries(tables).filter(([, rows]) => rows !== undefined && rows.length > 0));
}

/** @param {Row} d */
function withoutNulls(d) {
  const { ok, op, ...rest } = d;
  return Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== null));
}

/** @param {Row} d */
function helpOf(d) {
  return pick(d, ['help']);
}
