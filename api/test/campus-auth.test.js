const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodePrincipal, parseMemberships, authorizeCampus } = require('../src/campus-auth');
function makeRequest(principal) {
  const value = principal ? Buffer.from(JSON.stringify(principal)).toString('base64') : null;
  return { headers: { get: (key) => key === 'x-ms-client-principal' ? value : null } };
}
const principal = { identityProvider: 'aad', userId: 'u-1', userRoles: ['anonymous', 'authenticated'] };
test('decodes Static Web Apps authenticated principal', () => assert.equal(decodePrincipal(makeRequest(principal)).userId, 'u-1'));
test('rejects missing, invalid and unauthenticated headers', () => {
  assert.equal(decodePrincipal(makeRequest(null)), null);
  assert.equal(decodePrincipal({ headers: { get: () => 'invalid!' } }), null);
  assert.equal(decodePrincipal(makeRequest({ identityProvider:'aad', userId:'u', userRoles:['anonymous'] })), null);
});
test('validates tenant IDs and role names in membership configuration', () => {
  assert.equal(parseMemberships(JSON.stringify([{identityProvider:'aad', userId:'u', tenantId:'spsu', roles:['campus-member']}])).ok, true);
  assert.equal(parseMemberships('[]').ok, false);
  assert.equal(parseMemberships(JSON.stringify([{identityProvider:'aad', userId:'u', tenantId:'bad/id', roles:['campus-admin']}])).ok, false);
  assert.equal(parseMemberships(JSON.stringify([{identityProvider:'aad', userId:'u', tenantId:'spsu', roles:['owner']}])).ok, false);
});
test('maps principals to tenant IDs and enforces roles', () => {
  process.env.CAMPUS_MEMBERSHIP_JSON = JSON.stringify([{identityProvider:'aad', userId:'u-1', tenantId:'spsu', roles:['campus-member']}]);
  assert.equal(authorizeCampus(makeRequest(principal), ['campus-member']).tenantId, 'spsu');
  assert.equal(authorizeCampus(makeRequest(principal), ['campus-admin']).status, 403);
});
test('fails closed without membership configuration', () => {
  delete process.env.CAMPUS_MEMBERSHIP_JSON;
  assert.equal(authorizeCampus(makeRequest(principal), []).status, 503);
});
test('rejects identity providers other than Entra ID', () => {
  process.env.CAMPUS_MEMBERSHIP_JSON = JSON.stringify([{identityProvider:'aad', userId:'u-1', tenantId:'spsu', roles:['campus-admin']}]);
  assert.equal(authorizeCampus(makeRequest({...principal, identityProvider:'github'}), []).status, 403);
});
