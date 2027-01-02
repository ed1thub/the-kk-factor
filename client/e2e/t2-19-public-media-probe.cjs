const assert = require('node:assert/strict');
const base = 'https://blue-plant-05f65f500.4.azurestaticapps.net';
const report = record => console.log('T2.19 staging ' + JSON.stringify(record));
const request = (url, opts = {}) => fetch(url, {
  ...opts, redirect: 'error', signal: AbortSignal.timeout(20000)
});
async function run() {
  for (const path of ['/api/admin/access', '/api/admin/articles', '/api/media']) {
    const response = await request(base + path);
    report({check:'unauthenticated protected GET', path, status:response.status});
    assert.equal(response.status, 401);
    await response.body?.cancel();
  }
  const response = await request(base + '/api/tracks');
  report({check:'public catalogue', status:response.status});
  assert.equal(response.status, 200);
  const tracks = await response.json();
  assert(Array.isArray(tracks));
  const allowed = ['artist','audio','audioUrl','durationSeconds','id','licence','title'].sort();
  const licenceAllowed = ['attribution','name','sourceUrl'].sort();
  const shape = tracks.every(t =>
    JSON.stringify(Object.keys(t).sort()) === JSON.stringify(allowed) &&
    JSON.stringify(Object.keys(t.licence || {}).sort()) === JSON.stringify(licenceAllowed));
  report({check:'public track field allow-list', passed:shape, count:tracks.length});
  assert(shape);
  const track = tracks.find(t => t.title === 'Carefree' && t.artist === 'Kevin MacLeod');
  if (!track?.audioUrl) {
    report({check:'signed demo read', status:'blocked: seeded public demo missing or no URL'});
    return;
  }
  const signed = new URL(track.audioUrl);
  const validHost = signed.protocol === 'https:' &&
    signed.hostname === 'stkkfactorstg32326.blob.core.windows.net' &&
    signed.pathname.startsWith('/media/') && !signed.username && !signed.password && !signed.port;
  assert(validHost);
  const scoped = signed.searchParams.get('sp') === 'r' &&
    signed.searchParams.get('spr') === 'https' &&
    signed.searchParams.has('skoid') && signed.searchParams.has('sktid');
  const sig = signed.searchParams.get('sig');
  assert(sig && scoped);
  const remaining = new Date(signed.searchParams.get('se')).getTime() - Date.now();
  assert(remaining > 0 && remaining < 16 * 60 * 1000);
  report({check:'SAS scope', readOnlyHttps:true, userDelegation:true, expiryWithin16Minutes:true});
  const unsigned = new URL(signed);
  unsigned.search = '';
  const altered = new URL(signed);
  altered.searchParams.set('sig', (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1));
  for (const [name, url, allowedStatus] of [
    ['valid 1 KiB range', signed, [206]],
    ['unsigned range', unsigned, [401, 403, 409]],
    ['altered signature range', altered, [403]]
  ]) {
    const result = await request(url, {headers:{Range:'bytes=0-1023'}});
    const size = result.status === 206 ? (await result.arrayBuffer()).byteLength : null;
    if (result.status !== 206) await result.body?.cancel();
    report({check:name, status:result.status, bytes:size});
    assert(allowedStatus.includes(result.status));
    if (result.status === 206) assert.equal(size, 1024);
  }
  report({check:'complete', scope:'existing demo read only; exact expiry boundary and deployed upload cleanup not exercised'});
}
run().catch(error => {
  // Do not print request URLs, response contents or stack traces.
  console.error('T2.19 deployed media probe did not pass:', error.name);
  process.exitCode = 1;
});
