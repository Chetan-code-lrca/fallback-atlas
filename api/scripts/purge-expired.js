const { execFileSync } = require('node:child_process');
const { TableClient } = require('@azure/data-tables');
const { RETENTION_POLICIES, purgeExpiredEntities } = require('../src/retention-policy');

function createAzureCliCredential() {
  let cached = null;
  return {
    async getToken() {
      if (cached && cached.expiresOnTimestamp > Date.now() + 60_000) return cached;
      const raw = execFileSync('az', [
        'account', 'get-access-token',
        '--resource', 'https://storage.azure.com/',
        '--output', 'json'
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const token = JSON.parse(raw);
      const expiresOnTimestamp = Number(token.expiresOnTimestamp) || Date.parse(String(token.expiresOn || ''));
      if (typeof token.accessToken !== 'string' || !token.accessToken || !Number.isFinite(expiresOnTimestamp)) {
        throw new Error('Azure CLI did not return a valid Storage access token.');
      }
      cached = { token: token.accessToken, expiresOnTimestamp };
      return cached;
    }
  };
}

async function main() {
  const endpoint = process.env.AZURE_STORAGE_TABLE_ENDPOINT;
  if (!endpoint) throw new Error('AZURE_STORAGE_TABLE_ENDPOINT is required.');
  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.table.core.windows.net')) {
    throw new Error('AZURE_STORAGE_TABLE_ENDPOINT must be an HTTPS Azure Table Storage endpoint.');
  }
  const credential = createAzureCliCredential();
  const now = new Date();
  const results = [];
  for (const policy of RETENTION_POLICIES) {
    const table = new TableClient(endpoint, policy.tableName, credential);
    results.push(await purgeExpiredEntities(table, policy, now));
  }
  process.stdout.write(JSON.stringify({ status: 'success', executedAt: now.toISOString(), tables: results }) + '\n');
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`Retention cleanup failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
module.exports = { createAzureCliCredential, main };
