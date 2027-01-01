import assert from 'node:assert/strict';

// Opt in only to the private Unix socket made by ci-storage-sql.sh. Never accept a URL or host override.
export function disposablePostgres() {
  const host = process.env.HOLOFOLDER_SQL_SOCKET;
  if (!host) return null;
  assert.match(host, /^\/tmp\/holofolder-ci\.[a-zA-Z0-9]{10}$/);
  return { host, port: 55489, user: 'fixture_admin' };
}
