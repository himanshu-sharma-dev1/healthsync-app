import { z } from 'zod';
import { allow, check, route } from './common.js';

// Curated public examples, not the formulary. Never interpolate a note,
// prescription or user-entered search term into a request to a third party.
const catalog = [
  ['313782', 'acetaminophen 325 MG Oral Tablet', ['paracetamol']],
  ['197361', 'amlodipine 5 MG Oral Tablet'],
  ['308182', 'amoxicillin 250 MG Oral Capsule'],
  ['617312', 'atorvastatin 10 MG Oral Tablet'],
  ['1014678', 'cetirizine hydrochloride 10 MG Oral Tablet'],
  ['310965', 'ibuprofen 200 MG Oral Tablet'],
  ['979485', 'losartan potassium 25 MG Oral Tablet'],
  ['860975', '24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet'],
  ['198051', 'omeprazole 20 MG Delayed Release Oral Capsule'],
].map(([code, name, aliases = []]) => ({ code, name, aliases }));

const label = z.object({
  // SPL SETIDs use GUID syntax. Some published identifiers predate RFC 4122 variants.
  setid: z.guid(),
  title: z.string().min(1).max(640),
  published_date: z.string().max(32),
  spl_version: z.number().int().positive(),
});
async function readJson(url) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(4800),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Reference currently unavailable');
  return response.json();
}
async function checkSources({ code, name }, read) {
  const conceptUrl = 'https://rxnav.nlm.nih.gov/REST/rxcui/' + code + '/properties.json';
  const labelsUrl =
    'https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?rxcui=' + code + '&pagesize=3';
  const { properties: p } = await read(conceptUrl);
  if (p?.rxcui !== code || p.name !== name || p.tty !== 'SCD' || p.suppress !== 'N')
    throw new Error('RxNorm confirmation failed');
  const result = {
    code,
    name,
    conceptUrl,
    labelsUrl,
    checkedAt: new Date(),
    labelsAvailable: false,
    labels: [],
  };
  try {
    const { data } = await read(labelsUrl);
    if (!Array.isArray(data)) return result;
    for (const item of data.slice(0, 3)) {
      const row = label.safeParse(item);
      if (!row.success) continue;
      const { setid, title, published_date: published, spl_version: version } = row.data;
      result.labels.push({
        setid,
        title,
        published,
        version,
        url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + setid,
      });
    }
    result.labelsAvailable = data.length === 0 || result.labels.length > 0;
  } catch {
    /* Keep the confirmed RxNorm identity when DailyMed is unavailable. */
  }
  return result;
}

export function referenceRoutes(api, { referenceRead = readJson } = {}) {
  const cache = new Map();
  const readers = allow('doctor', 'pharmacy');
  api.get('/reference/medicines', readers, (_req, res) => res.json(catalog));
  api.get(
    '/reference/medicines/:code',
    readers,
    route(async (req, res) => {
      z.strictObject({}).parse(req.query);
      const entry = catalog.find((c) => c.code === req.params.code);
      check(entry, 404, 'Choose a product in the reference list.');
      let row = cache.get(entry.code);
      if (!row || row.until < Date.now()) {
        // One shared request per catalog entry. Cache good responses for 12 hours,
        // and cool down briefly if either service has failed.
        row = { until: Date.now() + 60000 };
        row.pending = checkSources(entry, referenceRead)
          .then((value) => {
            if (value.labelsAvailable) row.until = Date.now() + 12 * 3600000;
            return value;
          })
          .catch(() => null);
        cache.set(entry.code, row);
      }
      const result = await row.pending;
      check(result, 502, 'RxNorm could not confirm this product. Check the source or try again later.');
      res.json(result);
    }),
  );
}
