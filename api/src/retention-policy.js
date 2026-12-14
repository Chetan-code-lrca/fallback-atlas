const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const RETENTION_POLICIES = Object.freeze([
  Object.freeze({ tableName: 'Reports', timestampProperty: 'createdAt', maxAgeMs: 30 * DAY_MS }),
  Object.freeze({ tableName: 'WifiScans', timestampProperty: 'createdAt', maxAgeMs: 15 * MINUTE_MS }),
  Object.freeze({ tableName: 'ConnectivityStatus', timestampProperty: 'updatedAt', maxAgeMs: 15 * MINUTE_MS })
]);

function retentionFilter(policy, now = new Date()) {
  if (!policy || typeof policy.tableName !== 'string' ||
      typeof policy.timestampProperty !== 'string' ||
      !Number.isFinite(policy.maxAgeMs) || policy.maxAgeMs <= 0 ||
      !(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TypeError('A valid retention policy and current date are required.');
  }
  return `${policy.timestampProperty} lt '${new Date(now.getTime() - policy.maxAgeMs).toISOString()}'`;
}

async function purgeExpiredEntities(tableClient, policy, now = new Date()) {
  if (!tableClient || typeof tableClient.listEntities !== 'function' ||
      typeof tableClient.deleteEntity !== 'function') {
    throw new TypeError('A valid Azure Table client is required.');
  }
  const cutoffMs = now.getTime() - policy.maxAgeMs;
  let scanned = 0;
  let deleted = 0;
  try {
    for await (const entity of tableClient.listEntities({ queryOptions: { filter: retentionFilter(policy, now) } })) {
      scanned += 1;
      const timestamp = Date.parse(String(entity[policy.timestampProperty] || ''));
      if (!Number.isFinite(timestamp) || timestamp >= cutoffMs) continue;
      if (typeof entity.partitionKey !== 'string' || typeof entity.rowKey !== 'string') {
        throw new Error('An expired table entity is missing its storage keys.');
      }
      try {
        await tableClient.deleteEntity(entity.partitionKey, entity.rowKey);
        deleted += 1;
      } catch (error) {
        if (error.statusCode !== 404 && error.code !== 'ResourceNotFound') throw error;
      }
    }
  } catch (error) {
    const serviceCode = error && error.details && error.details.errorCode;
    if (error.statusCode === 404 || error.code === 'TableNotFound' || serviceCode === 'TableNotFound') {
      return { table: policy.tableName, scanned, deleted, skipped: 'table-not-created' };
    }
    throw error;
  }
  return { table: policy.tableName, scanned, deleted };
}

module.exports = { RETENTION_POLICIES, retentionFilter, purgeExpiredEntities };
