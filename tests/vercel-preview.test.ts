import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('production builds and previews require a current labelled same-repository head', () => {
  const pr = {
    state: 'open',
    head: { sha: 'abc', repo: { full_name: 'Cal-Morris/holofolder' } },
    labels: [{ name: 'vercel-preview' }],
  };
  function result(ref: string, data: unknown, environment = 'preview') {
    const child = spawnSync(
      'node',
      [
        '--input-type=module',
        '-e',
        `globalThis.fetch=async()=>Response.json(${JSON.stringify(data)});await import('./scripts/ignore-unlabelled-preview.mjs')`,
      ],
      {
        env: {
          PATH: process.env.PATH,
          NODE_ENV: 'test',
          VERCEL_ENV: environment,
          VERCEL_GIT_COMMIT_REF: ref,
          VERCEL_GIT_COMMIT_SHA: 'abc',
        },
      },
    );
    assert.equal(child.stderr.toString(), '');
    return child.status;
  }
  const ref = 'vercel-preview/7';
  assert.equal(result('main', null, 'production'), 1);
  assert.equal(result('ordinary', pr), 0);
  assert.equal(result(ref, pr), 1);
  assert.equal(result(ref, { ...pr, labels: [] }), 0);
  assert.equal(result(ref, { ...pr, state: 'closed' }), 0);
  assert.equal(result(ref, { ...pr, head: { ...pr.head, sha: 'old' } }), 0);
  assert.equal(result(ref, { ...pr, head: { ...pr.head, repo: { full_name: 'fork/holofolder' } } }), 0);
});
