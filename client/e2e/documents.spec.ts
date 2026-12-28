import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { sampleVisit, clinicDay } from './support';

test('the prescription is separate from private notes and earlier revisions stay visibly superseded', async ({
  request,
  page,
}) => {
  const { sign, login, visit, update } = await sampleVisit(request, 'Isha', 38);
  const instructions = 'Private follow-up directions';
  const summary =
    'Private overview. ' + 'Example of a longer visit summary. '.repeat(90) + 'End of original summary.';
  const medicine = {
    name: 'Demo B',
    instructions: 'For a sample case only',
    times: ['07:00', '19:30'],
    days: 3,
    start: clinicDay(1),
  };
  const initial = await sign({ summary, instructions, medicines: [medicine] });
  await login(page);
  await page.goto('/patient/visit/' + visit.id);
  const download = async (name: string) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name, exact: true }).last().click(),
    ]);
    return {
      contents: (await readFile(await file.path())).toString('latin1'),
      name: file.suggestedFilename(),
    };
  };
  const prescription = await download('Download prescription');
  expect(prescription.name).toMatch(/^prescription-1-.*pdf$/);
  for (const value of [
    'Demo B',
    'For a sample case only',
    '07:00',
    '19:30',
    'Signed by Dr. Aditi Rao',
    'Isha Kapoor',
  ])
    expect(prescription.contents).toContain(value);
  for (const value of [instructions, 'Private overview', 'Fictional visit with Isha'])
    expect(prescription.contents).not.toContain(value);
  const receipt = await download('Download receipt');
  expect(receipt.contents).toContain('INR 650.00');
  for (const text of [medicine.name, instructions, 'Private overview'])
    expect(receipt.contents).not.toContain(text);
  // Freeze only the list poll. A second clinician tab releases an amendment
  // while the patient still has the previous snapshot on screen.
  const stale = await page.evaluate(async () =>
    (
      await fetch('/api/appointments', {
        headers: { Authorization: 'Bearer ' + sessionStorage.getItem('hs-clinic-session') },
      })
    ).json(),
  );
  await page.route('**/api/appointments', (route) => route.fulfill({ json: stale }));
  const draft = await update(visit.id, 'draft', {
    revision: initial.revision,
    summary: 'नया उदाहरण',
    instructions: 'Revised sample instructions',
    followUp: '',
    medicines: [],
  });
  await update(visit.id, 'sign', { revision: draft.revision });
  const unexpected: string[] = [];
  const onDownload = (file: { suggestedFilename: () => string }) =>
    unexpected.push(file.suggestedFilename());
  page.on('download', onDownload);
  await page.getByRole('button', { name: 'Download prescription' }).click();
  await expect(page.getByRole('alert')).toContainText('latest signed prescription');
  expect(unexpected).toEqual([]);
  page.off('download', onDownload);
  await page.unroute('**/api/appointments');
  await page.reload();
  const revised = await download('Download PDF');
  expect(revised.contents).toContain('Revised sample instructions');
  expect(revised.contents).toContain('/Subtype /Image');
  await page.getByText('Superseded revision 1').click();
  await expect(page.getByRole('button', { name: 'Download prescription' })).toHaveCount(0);
  const original = await download('Download PDF');
  const count = (original.contents.match(/\/Type \/Page\b/g) || []).length;
  expect(count).toBeGreaterThan(1);
  expect(original.contents.match(/SUPERSEDED/g)).toHaveLength(count);
  expect(original.contents).toContain('End of original summary.');
  expect(original.contents).toContain('Page ' + count + ' of ' + count);
});
