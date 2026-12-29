import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import request from 'supertest';
import { handleError } from '../src/clinic/common.js';
import { referenceRoutes } from '../src/clinic/references.js';

function fixture(read) {
  const app = express();
  app.use((req, res, next) => {
    req.user = { role: req.get('role') };
    next();
  });
  referenceRoutes(app, { referenceRead: read });
  app.use(handleError);
  return (path = '', role = 'doctor') =>
    request(app)
      .get('/reference/medicines' + path)
      .set('role', role);
}
const props = {
  properties: { rxcui: '313782', name: 'acetaminophen 325 MG Oral Tablet', tty: 'SCD', suppress: 'N' },
};
const setid = 'f0000001-46b6-407c-ea4b-048eb72ff03f';
const label = { setid, title: 'Example tablet', spl_version: 12, published_date: 'Dec 22, 2026' };
test('only clinicians and pharmacy can check a fixed public drug reference, with no free text sent', async () => {
  const urls = [];
  const get = fixture(async (url) => {
    urls.push(url);
    return url.includes('rxnav') ? props : { data: [label, { ...label, setid: 'broken-link' }] };
  });
  for (const role of ['admin', 'patient', 'lab']) await get('/313782', role).expect(403);
  await get('/1111').expect(404);
  await get('/313782?q=private').expect(400);
  assert.ok(
    (await get().expect(200)).body.some((r) => r.code === '313782' && r.aliases.includes('paracetamol')),
  );
  assert.deepEqual(urls, []);
  const { body } = await get('/313782').expect(200);
  assert.equal(body.name, props.properties.name);
  assert.equal(body.labels.length, 1);
  assert.equal(body.labels[0].setid, setid);
  assert.equal(body.labels[0].version, 12);
  assert.equal(body.labels[0].url, 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + setid);
  assert.equal(body.labelsAvailable, true);
  assert.deepEqual((await get('/313782', 'pharmacy').expect(200)).body, body);
  assert.deepEqual(urls, [
    'https://rxnav.nlm.nih.gov/REST/rxcui/313782/properties.json',
    'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?rxcui=313782&pagesize=3',
  ]);
});
test('unavailable or mismatched concepts cannot become a verified label, and label outages remain distinct from empty results', async () => {
  for (const response of [
    {},
    { properties: { ...props.properties, rxcui: '895' } },
    { properties: { ...props.properties, suppress: 'Y' } },
    { properties: { ...props.properties, name: 'Different form' } },
  ]) {
    const get = fixture(async (url) => {
      assert.ok(url.includes('rxnav'));
      return response;
    });
    await get('/313782').expect(502);
  }
  const unavailable = fixture(async () => {
    throw new Error('provider secret');
  });
  const error = await unavailable('/313782').expect(502);
  assert.doesNotMatch(error.text, /secret/);
  const noLabels = fixture(async (url) => {
    if (url.includes('rxnav')) return props;
    throw new Error('offline');
  });
  const { body } = await noLabels('/313782').expect(200);
  assert.equal(body.labelsAvailable, false);
  assert.deepEqual(body.labels, []);
  const empty = fixture(async (url) => (url.includes('rxnav') ? props : { data: [] }));
  assert.equal((await empty('/313782').expect(200)).body.labelsAvailable, true);
});
