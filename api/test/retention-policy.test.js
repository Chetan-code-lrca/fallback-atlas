const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RETENTION_POLICIES, retentionFilter, purgeExpiredEntities } = require('../src/retention-policy');

test('retention policies cover all three shared tables', () => {
  assert.deepEqual(RETENTION_POLICIES.map((policy) => policy.tableName), ['Reports', 'WifiScans', 'ConnectivityStatus']);
  assert.match(retentionFilter(RETENTION_POLICIES[0], new Date('2026-12-14T00:00:00Z')), /createdAt lt/);
});

test('deletes expired entities and preserves fresh entities', async () => {
  const rows = [
    { partitionKey:'campus_a_reports', rowKey:'old', createdAt:'2026-12-14T11:58:00Z' },
    { partitionKey:'campus_a_reports', rowKey:'fresh', createdAt:'2026-12-14T11:59:30Z' }
  ];
  const deleted = [];
  const table = {
    listEntities() { return { async *[Symbol.asyncIterator]() { yield* rows; } }; },
    async deleteEntity(pk, rk) { deleted.push([pk, rk]); }
  };
  const result = await purgeExpiredEntities(table, { tableName:'Reports', timestampProperty:'createdAt', maxAgeMs:60_000 }, new Date('2026-12-14T12:00:00Z'));
  assert.equal(result.scanned, 2);
  assert.equal(result.deleted, 1);
  assert.deepEqual(deleted, [['campus_a_reports', 'old']]);
});

test('missing optional table is skipped instead of failing the full retention run', async () => {
  const table = {
    listEntities() { return { async *[Symbol.asyncIterator]() { const error = new Error('not found'); error.statusCode = 404; throw error; } }; },
    async deleteEntity() {}
  };
  const result = await purgeExpiredEntities(table, { tableName:'ConnectivityStatus', timestampProperty:'updatedAt', maxAgeMs:1000 }, new Date());
  assert.equal(result.skipped, 'table-not-created');
});

test('rejects malformed expired records without storage keys', async () => {
  const table = {
    listEntities() { return { async *[Symbol.asyncIterator]() { yield { rowKey:'bad', createdAt:'2020-01-01T00:00:00Z' }; } }; },
    async deleteEntity() {}
  };
  await assert.rejects(purgeExpiredEntities(table, { tableName:'Reports', timestampProperty:'createdAt', maxAgeMs:1000 }, new Date('2026-12-14T12:00:00Z')), /missing its storage keys/);
});
