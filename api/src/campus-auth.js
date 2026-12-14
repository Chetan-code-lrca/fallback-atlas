const ALLOWED_ROLES = new Set(['campus-member', 'campus-scanner', 'campus-admin']);
const TENANT_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const MAX_HEADER_BYTES = 12 * 1024;
const MAX_CONFIG_BYTES = 64 * 1024;
const MAX_MEMBERS = 1000;

function readHeader(request, name) {
  if (!request || !request.headers) return null;
  if (typeof request.headers.get === 'function') return request.headers.get(name);
  const value = request.headers[name] || request.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function decodePrincipal(request) {
  const encoded = readHeader(request, 'x-ms-client-principal');
  if (typeof encoded !== 'string' || !encoded || encoded.length > MAX_HEADER_BYTES ||
      encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null;
  try {
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.length > MAX_HEADER_BYTES) return null;
    const principal = JSON.parse(bytes.toString('utf8'));
    if (!principal || typeof principal !== 'object' || Array.isArray(principal) ||
        typeof principal.identityProvider !== 'string' || principal.identityProvider.length > 40 ||
        typeof principal.userId !== 'string' || !principal.userId.trim() || principal.userId.length > 256 ||
        !Array.isArray(principal.userRoles) || principal.userRoles.length > 32 ||
        principal.userRoles.some((role) => typeof role !== 'string' || role.length > 80)) return null;
    const roles = principal.userRoles.map((role) => role.toLowerCase());
    if (!roles.includes('authenticated')) return null;
    return { identityProvider: principal.identityProvider.toLowerCase(), userId: principal.userId, roles };
  } catch {
    return null;
  }
}

function parseMemberships(raw) {
  if (typeof raw !== 'string' || !raw.trim() || Buffer.byteLength(raw, 'utf8') > MAX_CONFIG_BYTES) {
    return { ok: false, memberships: new Map() };
  }
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > MAX_MEMBERS) return { ok: false, memberships: new Map() };
    const memberships = new Map();
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
          typeof entry.identityProvider !== 'string' ||
          typeof entry.userId !== 'string' || !entry.userId.trim() || entry.userId.length > 256 ||
          typeof entry.tenantId !== 'string' || !TENANT_ID_PATTERN.test(entry.tenantId) ||
          !Array.isArray(entry.roles) || entry.roles.length < 1 ||
          entry.roles.some((role) => typeof role !== 'string' || !ALLOWED_ROLES.has(role))) return { ok: false, memberships: new Map() };
      const provider = entry.identityProvider.toLowerCase();
      if (provider !== 'aad') return { ok: false, memberships: new Map() };
      const key = provider + '\u0000' + entry.userId;
      if (memberships.has(key)) return { ok: false, memberships: new Map() };
      memberships.set(key, { tenantId: entry.tenantId.toLowerCase(), roles: Array.from(new Set(entry.roles)) });
    }
    return { ok: true, memberships };
  } catch {
    return { ok: false, memberships: new Map() };
  }
}

function authorizeCampus(request, requiredRoles = []) {
  const principal = decodePrincipal(request);
  if (!principal) return { ok: false, status: 401, error: 'authentication_required',
    message: 'Sign in with an approved Microsoft account to access shared campus data.' };
  if (principal.identityProvider !== 'aad') return { ok: false, status: 403,
    error: 'identity_provider_not_allowed', message: 'Use Microsoft sign-in for this campus workspace.' };
  const config = parseMemberships(process.env.CAMPUS_MEMBERSHIP_JSON);
  if (!config.ok) return { ok: false, status: 503, error: 'campus_access_not_configured',
    message: 'Campus access has not been configured by the application administrator.' };
  const member = config.memberships.get(principal.identityProvider + '\u0000' + principal.userId);
  if (!member) return { ok: false, status: 403, error: 'campus_access_denied',
    message: 'Your Microsoft account has not been added to a campus workspace.' };
  if (requiredRoles.length && !requiredRoles.some((role) => member.roles.includes(role))) {
    return { ok: false, status: 403, error: 'campus_role_required',
      message: 'Your campus account does not have permission to perform this action.' };
  }
  return { ok: true, tenantId: member.tenantId, roles: member.roles, userId: principal.userId };
}

module.exports = { decodePrincipal, parseMemberships, authorizeCampus };
