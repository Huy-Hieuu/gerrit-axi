// SPDX-License-Identifier: Apache-2.0

/**
 * The default output, held to its one promise: it may leave out what says
 * nothing, and never a failure, a blocking label, or anything else that stops a
 * change. `--json` leaves out nothing at all.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { main } from '../src/axi/main.js';
import { EXIT } from '../src/axi/main.js';
import { Session } from '../src/core/session.js';
import { captureStream, fakeFetch, fakeRunner, fixture } from './helpers.js';

const REMOTE = 'ssh://ada@gerrit.example.com:29418/acme/apps/widget-console\n';
const ENV = { XDG_CONFIG_HOME: '/nonexistent-xdg-for-tests', PATH: '' };
const ADA = { name: 'Ada', username: 'ada', email: 'ada@example.com' };
const GRACE = { name: 'Grace', username: 'grace', email: 'grace@example.com' };
const ALAN = { name: 'Alan', username: 'alan', email: 'alan@example.com' };

/** @param {Record<string, any>} [over] */
function row(over = {}) {
  const number = over.number ?? 200501;
  return {
    project: 'acme/apps/widget-console', branch: 'main', id: `I${'a'.repeat(40)}`, number,
    subject: 'Drain the queue', owner: ADA, status: 'NEW', createdOn: 1785500000, lastUpdated: 1785600000,
    url: `https://gerrit.example.com/c/acme/apps/widget-console/+/${number}`,
    currentPatchSet: { number: 3, revision: 'a'.repeat(40), ref: `refs/changes/01/${number}/3`, approvals: [] },
    submitRecords: [{ status: 'NOT_READY', labels: [] }],
    ...over,
  };
}

/**
 * @param {string[]} argv
 * @param {{rows?: any[], comments?: any, git?: any[]}} [server]
 */
async function run(argv, { rows = [row()], comments = {}, git = [] } = {}) {
  const stdout = captureStream();
  const runner = fakeRunner([
    { match: (f, a) => f === 'git' && a.includes('remote'), result: { stdout: REMOTE } },
    ...git,
    { match: (f) => f === 'ssh', result: { stdout: `${rows.map((r) => JSON.stringify(r)).join('\n')}\n{"type":"stats"}\n` } },
  ]);
  const restored = Session.prototype.token;
  Session.prototype.token = async () => ({ token: 'placeholder-not-a-real-token', backend: 'file', location: null });
  try {
    const code = await main(argv, {
      cwd: '/some/checkout', env: ENV, stdout: stdout.stream, stderr: captureStream().stream, runner,
      fetchImpl: fakeFetch([{ path: /\/comments$/, body: `)]}'\n${JSON.stringify(comments)}` }]),
    });
    return { code, out: stdout.text, runner };
  } finally {
    Session.prototype.token = restored;
  }
}

test('show names every blocking label, with who voted what on it, and stops there', async () => {
  const blocked = row({
    currentPatchSet: {
      number: 3, revision: 'a'.repeat(40), ref: 'refs/changes/01/200501/3',
      approvals: [
        { type: 'Quokka-Review', value: '-2', by: ALAN, grantedOn: 1785600000 },
        { type: 'Quokka-Review', value: '1', by: GRACE, grantedOn: 1785600000 },
        { type: 'Quokka-Review', value: '0', by: ADA, grantedOn: 1785600000 },
        { type: 'Xylophone-Gate', value: '1', by: GRACE, grantedOn: 1785600000 },
      ],
    },
    submitRecords: [{ status: 'NOT_READY', labels: [
      { label: 'Quokka-Review', status: 'REJECT', by: ALAN },
      { label: 'Xylophone-Gate', status: 'OK', by: GRACE },
      { label: 'Zebu-Herding', status: 'NEED' },
      { label: 'Yak-Shaving', status: 'IMPOSSIBLE' },
    ] }],
  });
  const { code, out } = await run(['show', '200501'], { rows: [blocked] });
  assert.equal(code, EXIT.ok);
  assert.equal(out, [
    'changes[1]{change,subject,status,submit,patch_set}:',
    '  200501,Drain the queue,NEW,NOT_READY,3',
    'blocking[3]{label,status,votes}:',
    '  Quokka-Review,REJECT,alan -2 grace +1',
    '  Yak-Shaving,IMPOSSIBLE,none',
    '  Zebu-Herding,NEED,none',
    '',
  ].join('\n'));
});

test('a change no label explains is said to be blocked, never left looking ready', async () => {
  const silent = await run(['show', '200501']);
  assert.match(silent.out, /^notes\[1\]: "?200501: not submittable, and the server names no blocking label/m);

  const broken = [row({ submitRecords: [{ status: 'RULE_ERROR', errorMessage: 'the submit rule could not be read' }] })];
  const ruled = await run(['show', '200501'], { rows: broken });
  assert.match(ruled.out, /^ {2}200501,Drain the queue,NEW,RULE_ERROR,3$/m);
  assert.match(ruled.out, /^rule_errors\[1\]\{change,error\}:\n {2}200501,the submit rule could not be read$/m);
  assert.deepEqual(JSON.parse((await run(['show', '200501', '--json'], { rows: broken })).out).rule_errors,
    [{ change: 200501, error: 'the submit rule could not be read' }]);

  const ready = await run(['show', '200501'], { rows: [row({ submitRecords: [{ status: 'OK', labels: [] }] })] });
  assert.doesNotMatch(ready.out, /notes|blocking/);
});

test('a replaced parent, a WIP state and a missing change show up exactly when they are so', async () => {
  const parent = (/** @type {any} */ flag) => ({ id: `I${'b'.repeat(40)}`, number: 200500, revision: 'b'.repeat(40), ref: 'refs/changes/00/200500/1', ...flag });
  const fine = await run(['show', '200501'], { rows: [row({ dependsOn: [parent({ isCurrentPatchSet: true })] })] });
  assert.match(fine.out, /^depends_on\[1\]\{related\}:\n {2}200500$/m);
  assert.doesNotMatch(fine.out, /missing|wip/);

  const stale = await run(['show', '200501', '999999'], {
    rows: [row({ wip: true, dependsOn: [parent({ isCurrentPatchSet: false })] })],
  });
  assert.match(stale.out, /^depends_on\[1\]\{change,related,current\}:\n {2}200501,200500,false$/m);
  assert.match(stale.out, /^missing\[1\]: 999999$/m);
  assert.match(stale.out, /^changes\[1\]\{change,subject,status,wip,submit,patch_set\}:$/m);
});

test('--fields adds columns and tables, all adds everything, and a wrong name is refused unasked', async () => {
  const some = await run(['show', '200501', '--fields', 'url,votes']);
  assert.match(some.out, /^changes\[1\]\{change,subject,status,submit,patch_set,url\}:$/m);
  assert.match(some.out, /^votes: \[\]$/m, 'a table asked for is there even when empty');

  const all = await run(['show', '200501', '--fields', 'all']);
  const json = JSON.parse((await run(['show', '200501', '--json'])).out);
  assert.ok(all.out.includes(`changes[1]{${Object.keys(json.changes[0]).join(',')}}:`));
  for (const name of ['labels', 'votes', 'depends_on', 'needed_by']) assert.match(all.out, new RegExp(`^${name}`, 'm'));

  const wrong = await run(['show', '200501', '--fields', 'vote']);
  assert.equal(wrong.code, EXIT.usage);
  assert.match(wrong.out, /^error: "unknown field for show: vote"$/m);
  assert.match(wrong.out, /^remedy: "Did you mean votes\? /m);
  assert.equal(wrong.runner.calls.some((c) => c.file === 'ssh'), false);
});

const comment = (/** @type {any} */ over) => ({
  author: GRACE, patch_set: 2, line: 7, updated: '2026-08-01 10:00:00.000000000', unresolved: true, message: 'x', ...over,
});

test('--unresolved keeps whole threads by their latest comment, before the bot filter can hide it', async () => {
  const comments = { 'a.txt': [
    // Opened unresolved, then answered and resolved.
    comment({ id: 'done1', message: 'Settled point' }),
    comment({ id: 'done2', in_reply_to: 'done1', author: ADA, unresolved: false, updated: '2026-08-01 11:00:00.000000000' }),
    // Resolved once, reopened since.
    comment({ id: 'open1', unresolved: false, message: 'Reopened point' }),
    comment({ id: 'open2', in_reply_to: 'open1', author: ALAN, updated: '2026-08-01 12:00:00.000000000', message: 'Still wrong' }),
    // A person's open question that a bot closed.
    comment({ id: 'bot1', message: 'Closed by the bot' }),
    comment({ id: 'bot2', in_reply_to: 'bot1', unresolved: false, tag: 'autogenerated:helper', updated: '2026-08-01 13:00:00.000000000' }),
  ] };
  for (const argv of [['comments', '200501', '--unresolved'], ['comments', '200501', '--unresolved', '--humans'],
    ['show', '200501', '--unresolved']]) {
    const document = JSON.parse((await run([...argv, '--json'], { comments })).out);
    assert.deepEqual(document.comments.map((/** @type {any} */ c) => c.id), ['open1', 'open2'], argv.join(' '));
  }
  const { out } = await run(['show', '200501', '--unresolved'], { comments });
  assert.match(out, /^comments\[2\]\{file,line,patch_set,author,id,in_reply_to,message\}:$/m);

  const none = await run(['comments', '200501', '--unresolved'], { comments: { 'a.txt': comments['a.txt'].slice(0, 2) } });
  assert.match(none.out, /^count: 0$/m, 'no open thread is said outright');
});

test('a cut body says so in the default output, with the call that lifts the cut', async () => {
  const comments = { 'a.txt': [comment({ id: 'long', message: 'y'.repeat(1500) })] };
  const { out } = await run(['comments', '200501'], { comments });
  assert.match(out, /message,chars,truncated\}:$/m);
  assert.match(out, /,1500,true$/m);
  assert.match(out, /^help\[1\]: Run `gerrit-axi comments 200501 --full`/m);
});

/** @param {{push?: any, rows: any[]}} server */
function publishing({ push, rows }) {
  const base = '0'.repeat(40);
  const head = 'a'.repeat(40);
  const log = [head, head, base, 'Ada', 'ada@example.com', '1785600000 +0000', 'Ada', 'ada@example.com',
    '1785600000 +0000', `Drain the queue\n\nChange-Id: I${head}\n`].join('\0') + '\0';
  const on = (/** @type {string} */ word) => (/** @type {string} */ f, /** @type {readonly string[]} */ a) => f === 'git' && a.includes(word);
  return {
    rows,
    git: [
      { match: on('ls-remote'), result: { stdout: `ref: refs/heads/main\tHEAD\n${base}\tHEAD\n` } },
      { match: on(`${base}^{commit}`), result: { stdout: base } },
      { match: on('HEAD^{commit}'), result: { stdout: head } },
      { match: on('merge-base'), result: { stdout: base } },
      { match: on('log'), result: { stdout: log } },
      { match: on('push'), result: push ?? { stdout: `To x\n*\t${head}:refs/for/main\t[new reference]\nDone\n` } },
    ],
  };
}

test('a clean publish is the change, its patch set and its link', async () => {
  const { code, out } = await run(['publish', '--squash'], publishing({ rows: [row()] }));
  assert.equal(code, EXIT.ok);
  assert.equal(out, 'change: 200501\npatch_set: 3\nurl: "https://gerrit.example.com/c/acme/apps/widget-console/+/200501"\n');
});

test('a publish says what the server said beyond the routine, and what did not go as asked', async () => {
  const head = 'a'.repeat(40);
  const url = row().url;
  const warned = await run(['publish', '--squash'], publishing({
    rows: [row({ currentPatchSet: { number: 4, revision: 'b'.repeat(40), ref: 'refs/changes/01/200501/4' }, wip: true })],
    push: {
      stdout: `To x\n*\t${head}:refs/for/main\t[new reference]\nDone\n`,
      stderr: [
        'remote: Resolving deltas: 100% (6/6)        ', 'remote: Processing changes: refs: 1, updated: 1, done    ',
        'remote: commit aaaaaaa: warning: subject >50 characters', 'remote: ', 'remote: SUCCESS        ', 'remote: ',
        `remote:   ${url} Drain the queue [NEW]        `, 'remote: ',
        'remote: The following approvals got outdated and were removed:', 'remote: * Quokka-Review+2 by Grace', '',
      ].join('\n'),
    },
  }));
  assert.equal(warned.code, EXIT.ok);
  assert.match(warned.out, /^wip: true$/m);
  assert.match(warned.out, /^notes\[1\]: "200501: the commit pushed is not its current patch set"$/m);
  const said = /^server_messages\[3\]: (.*)$/m.exec(warned.out)?.[1] ?? '';
  assert.match(said, /subject >50 characters/);
  assert.match(said, /approvals got outdated/);
  assert.match(said, /Quokka-Review\+2 by Grace/);

  const same = await run(['publish', '--squash'], publishing({
    rows: [row()],
    push: { code: 1, stdout: `To x\n!\t${head}:refs/for/main\t[remote rejected] (no new changes)\nDone\n` },
  }));
  assert.equal(same.code, EXIT.ok);
  assert.match(same.out, /^notes\[1\]: "?no new patch set: the server already held every commit"?$/m);

  const gone = await run(['publish', '--squash'], publishing({ rows: [] }));
  assert.match(gone.out, /^notes\[1\]: .*the server returned no change for Ia{40}/m);
});

test('publish --reviewer asks on the push and reports who the server does not list', async () => {
  const listed = row({ allReviewers: [GRACE] });
  const good = await run(['publish', '--squash', '--reviewer', 'Grace@example.com'], publishing({ rows: [listed] }));
  assert.equal(good.code, EXIT.ok);
  assert.doesNotMatch(good.out, /reviewers/);
  assert.ok(good.runner.calls.find((c) => c.args.includes('push'))?.args.at(-1)?.endsWith(':refs/for/main%r=Grace@example.com'));
  assert.ok(good.runner.calls.find((c) => c.file === 'ssh')?.args.includes('--all-reviewers'));

  // Repeating the option adds to it, and one reviewer missing is reported alone.
  const argv = ['publish', '--squash', '--reviewer', 'grace', '--reviewer=alan, ada'];
  const partial = await run(argv, publishing({ rows: [listed] }));
  assert.ok(partial.runner.calls.find((c) => c.args.includes('push'))?.args.at(-1)?.endsWith('%r=grace,r=alan,r=ada'));
  assert.match(partial.out, /^reviewers_unconfirmed\[2\]: alan,ada$/m);
  const json = JSON.parse((await run([...argv, '--json'], publishing({ rows: [listed] }))).out);
  assert.deepEqual([json.reviewers, json.reviewers_unconfirmed], [['grace', 'alan', 'ada'], ['alan', 'ada']]);

  const plain = await run(['publish', '--squash', '--json'], publishing({ rows: [listed] }));
  assert.equal('reviewers' in JSON.parse(plain.out), false);
  assert.equal(plain.runner.calls.some((c) => c.args.includes('--all-reviewers')), false, 'not asked for unless needed');

  const empty = await run(['publish', '--squash', '--reviewer', ' , '], publishing({ rows: [listed] }));
  assert.equal(empty.code, EXIT.usage);
  assert.equal(empty.runner.calls.some((c) => c.args.includes('push')), false);
});

test('an error record is the same whole record in the default output', async () => {
  const { code, out } = await run(['show']);
  assert.equal(code, EXIT.usage);
  assert.match(out, /^ok: false\nop: show\nerror: /);
  assert.match(out, /^code: BAD_USAGE\nkind: usage$/m);
});

test('the recorded stack keeps every blocking label the complete record has', async () => {
  const rows = fixture('query-stack.txt').trim().split('\n').map((line) => JSON.parse(line)).filter((r) => r.number);
  const argv = ['show', ...rows.map((r) => String(r.number))];
  const json = JSON.parse((await run([...argv, '--json'], { rows })).out);
  const { out } = await run(argv, { rows });
  const blocking = json.labels.filter((/** @type {any} */ l) => l.blocking);
  assert.ok(blocking.length >= 3);
  assert.match(out, new RegExp(`^blocking\\[${blocking.length}\\]`, 'm'));
  for (const l of blocking) assert.ok(out.includes(`\n  ${l.change},${l.label},${l.status},`), `${l.change} ${l.label}`);
});
