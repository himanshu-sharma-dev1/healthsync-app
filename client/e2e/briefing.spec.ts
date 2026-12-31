import { test, expect } from '@playwright/test';
import { loginDemo, sampleVisit } from './support';

test('an administrator follows the handoff evidence, approves outreach and compares the refreshed counts', async ({
  request,
  page,
  browser,
}) => {
  const { sign, login, visit } = await sampleVisit(request, 'Sumi', 47, '14:00');
  await sign({ followUp: visit.date });
  const patient = await browser.newPage();
  try {
    await login(patient);
    await patient.goto('/patient/visit/' + visit.id);
    await patient.getByRole('button', { name: 'Request booking help' }).click();
    await expect(patient.getByText(/received your request/)).toBeVisible();
    await loginDemo(page, 'Admin');
    await page.getByRole('button', { name: /What needs attention/ }).click();
    await expect(page.getByLabel('Briefing focus')).toHaveValue('outstanding');
    await page.getByRole('button', { name: 'Run briefing' }).click();
    const source = page.getByRole('button', { name: /Sumi Kapoor · Booking help requested/ });
    const review = page.getByRole('group', { name: /Assignment for Sumi Kapoor/ });
    let claims = 0;
    await page.route('**/appointments/' + visit.id + '/outreach', async (route) => {
      if (route.request().postDataJSON().action !== 'claim') return route.continue();
      claims++;
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort('failed');
    });
    await review.getByText('Review assignment').click();
    await review.getByText('Cancel').click();
    expect(claims).toBe(0);
    await review.getByText('Review assignment').click();
    await review.getByText('Approve assignment').click();
    await expect(review).toContainText('Assigned to you');
    expect(claims).toBe(1);
    await source.click();
    await expect(page).toHaveURL(new RegExp(visit.id + '$'));
    await page.getByRole('button', { name: 'Invite patient' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText('Awaiting patient', { exact: true })).toBeVisible();
    await page.goto('/admin/assistant?focus=outstanding');
    await page.getByRole('button', { name: 'Run briefing' }).click();
    await expect(page.getByText('-1 since last check').first()).toBeVisible();
    await expect(source).toHaveCount(0);
    await page.reload();
    await page.getByText(/Recent briefings/).click();
    await expect(page.locator('.recent-briefs')).toContainText('No model calls');
    await page
      .locator('.recent-briefs')
      .getByText(/Execution details/)
      .first()
      .click();
    await expect(page.locator('.recent-briefs .agent-trace').first()).toContainText('Outreach');
    await expect(page.locator('.recent-briefs')).not.toContainText('Sumi');
  } finally {
    await patient.close();
  }
});

test('local coordination and timeline link back to signed evidence and an unsent doctor draft', async ({
  page,
  browser,
  request,
}) => {
  const { visit, sign, login, make } = await sampleVisit(request, 'Tanu', 49, '13:30');
  await sign({ followUp: visit.date });
  const second = await make(50, '13:30');
  await sign({ instructions: 'Second fictional direction' }, second.id);
  await login(page);
  await page.goto('/patient/records');
  await page.getByLabel('Ask my timeline').selectOption({ label: 'What changed since my previous visit?' });
  await expect(page.getByText(/Directions differ/)).toBeVisible();
  await page.getByRole('button', { name: /Second fictional direction/ }).click();
  await expect(page).toHaveURL(new RegExp(second.id + '$'));
  const doctor = await browser.newPage();
  try {
    await loginDemo(doctor, 'Doctor');
    await doctor.goto('/doctor/assistant');
    await doctor.getByLabel('Ask a question').fill('Which patients still need attention from yesterday?');
    await doctor.getByLabel('Ask assistant').click();
    await expect(doctor.getByText(/visits with open work/)).toBeVisible();
    await doctor.getByText('Check all visits', { exact: true }).click();
    await doctor
      .getByText(/Tanu Kapoor · .*open/)
      .first()
      .click();
    const detail = doctor.locator('details.hint').filter({ hasText: 'Tanu Kapoor' }).first();
    await expect(detail.getByText(/Follow-up · /)).toBeVisible();
    await detail.getByText('Investigate case').click();
    await expect(detail.getByText('Linked booking')).toBeVisible();
    await expect(detail.getByText('Both calendars')).toBeVisible();
    await detail.getByText('Continue in assistant').click();
    await expect(doctor.locator('.chat-memory')).toContainText('Tanu Kapoor');
    await doctor.getByText('Who owns this case?', { exact: true }).click();
    await expect(doctor.getByText('No assigned outreach owner.')).toBeVisible();
    await doctor.getByRole('button', { name: 'Coordination', exact: true }).click();
    await detail.getByText('Case history').click();
    await expect(detail.getByText(/Opened ·/)).toBeVisible();
    await doctor.goto('/doctor/visit/' + second.id);
    await doctor.getByText('Compare last two signed visits').click();
    await expect(doctor.getByText(/Directions differ/)).toBeVisible();
    await doctor.getByText('Draft instructions from signed plan').click();
    await doctor.getByText('Review before sending').click();
    await expect(doctor.locator('textarea').first()).toHaveValue(/Second fictional direction/);
  } finally {
    await doctor.close();
  }
});

test('the doctor reviews local excerpts and persists a SOAP draft without signing', async ({
  page,
  request,
}) => {
  const { visit } = await sampleVisit(request, 'Vani', 51, '13:30');
  await loginDemo(page, 'Doctor');
  await page.goto('/doctor/visit/' + visit.id);
  await page.getByRole('button', { name: 'Start consultation' }).click();
  await page.getByText('Prepare draft').click();
  await page.getByText('Prepare SOAP note').click();
  await expect(page.getByRole('textbox', { name: 'Subjective', exact: true })).toHaveValue(/Vani/);
  const append = page.getByText('Append reviewed SOAP note');
  await expect(append).toBeDisabled();
  for (const name of ['Objective', 'Assessment', 'Plan'])
    await page.getByRole('textbox', { name, exact: true }).fill('Fictional ' + name);
  await append.click();
  await page.getByText('Save draft', { exact: true }).click();
  await expect(page.getByText('Draft saved', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Visit summary')).toHaveValue(/Assessment — Fictional Assessment/);
});

test('mobile Hindi follow-ups keep the topic across reload and the execution graph is interactive', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/assistant');
  await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await page.getByRole('button', { name: 'सुझाव', exact: true }).click();
  await page.getByRole('button', { name: 'आज ली गई दवाएं' }).click();
  await expect(page.locator('.chat-memory')).toContainText('ली गई दर्ज दवाएं');
  await page.reload();
  await expect(page.locator('.chat-memory')).toContainText('Reported taken');
  await page.getByRole('button', { name: 'And yesterday?' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'marked taken' })).toBeVisible();
  await page.getByText('Clear context', { exact: true }).click();
  await expect(page.locator('.chat-memory')).toHaveCount(0);
  await page.getByRole('button', { name: 'Briefing', exact: true }).click();
  await page.getByRole('button', { name: 'Run briefing' }).click();
  await page.getByText('How this was checked').click();
  await page
    .locator('.brief-result')
    .getByText(/Execution details/)
    .click();
  const graph = page.locator('.brief-result .execution-map');
  await graph.getByRole('button').nth(1).click();
  await expect(graph.locator('.flow-inspector')).toContainText('Step 2 of 7');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('checkpoint survives reload and benchmark switches cohorts on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await loginDemo(page, 'Doctor');
  await page.goto('/doctor/assistant');
  await page.getByRole('button', { name: 'Briefing', exact: true }).click();
  await page.getByText(/Worklist review ·/).click();
  await page.getByRole('button', { name: 'Start review', exact: true }).click();
  await expect(page.locator('.review-line')).toHaveCount(3);
  await page.reload();
  await page.getByRole('button', { name: 'Briefing', exact: true }).click();
  await page.getByText('Worklist review · 3 of 7').click();
  await page.getByText('Resume review').click();
  await expect(page.locator('.review-line')).toHaveCount(6);
  await page.getByText('Resume review').click();
  await expect(page.locator('.review-line')).toHaveCount(7);
  await page.getByText('AI performance & search evaluations').click();
  await page.getByLabel('Evaluation set').selectOption('paraphrase');
  await expect(page.locator('.review-score span')).toHaveText(['3 / 12', '5 / 12', '12 / 12']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('chat keeps the input visible and pairs chronological replies while browsing tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await loginDemo(page, 'Patient');
  await page.goto('/patient/assistant');
  const input = page.getByLabel('Ask a question');
  const prompts = page.getByRole('button', { name: 'Suggestions', exact: true });
  await expect(input).toBeInViewport();
  await input.fill('My next appointment');
  await prompts.click();
  await expect(input).toBeInViewport();
  await page.getByRole('button', { name: 'My receipts', exact: true }).click();
  await expect(page.locator('.ai-response')).toHaveCount(1);
  await expect(page.locator('.ai-response').getByRole('status')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ask assistant' })).toBeEnabled();
  await expect(input).toHaveValue('My next appointment');
  await expect(prompts).toHaveAttribute('aria-expanded', 'false');
  await input.press('Enter');
  await expect(page.locator('.ai-question')).toHaveText(['My receipts', 'My next appointment']);
  await expect(page.locator('.ai-turn').last().getByRole('status')).toBeInViewport();
  await expect(input).toBeInViewport();
  await page.getByRole('button', { name: 'Briefing', exact: true }).click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(page.locator('.ai-response')).toHaveCount(2);
  await expect(page.locator('.ai-compose')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('search and resume a saved conversation on a phone without mixing follow-ups', async ({ page }) => {
  await loginDemo(page, 'Patient');
  await page.goto('/patient/assistant');
  await expect(page.getByRole('button', { name: 'Gemini', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Coordination' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await page.getByRole('button', { name: 'My next appointment', exact: true }).click();
  await expect(page.locator('.chat-memory')).toContainText('Appointments');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(page.locator('.ai-question')).toHaveCount(0);
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await page.getByRole('button', { name: /Which medicines did I mark/ }).click();
  await expect(page.locator('.chat-memory')).toContainText('Reported taken');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(page.locator('.ai-question')).toHaveText(/Which medicines/);
  await page.getByRole('button', { name: 'Chat history' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('searchbox').fill('appointment');
  await expect(drawer.locator('.thread-open')).toHaveCount(1);
  await drawer.locator('.thread-open').click();
  await expect(page.locator('.chat-memory')).toContainText('Appointments');
  await page.getByRole('button', { name: 'And tomorrow?' }).click();
  await expect(page.locator('.ai-question')).toHaveText(['My next appointment', 'And tomorrow?']);
  await expect(page.locator('.ai-response [role=status]').last()).toHaveText(/Appointments for/);
  await page.getByRole('button', { name: 'Chat history' }).click();
  page.once('dialog', (d) => d.accept());
  await drawer.getByRole('button', { name: 'Delete My next appointment' }).click();
  await expect(drawer.locator('.thread-open')).toHaveCount(1);
  await expect(drawer.locator('.thread-open')).toContainText('Which medicines');
  await drawer.getByRole('button', { name: 'Close history' }).click();
  await expect(page.locator('.ai-question')).toHaveCount(0);
});

test('filter billing suggestions, reuse an answer and open payments from chat', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await loginDemo(page, 'Patient');
  await page.goto('/patient/assistant');
  await page.getByRole('button', { name: 'Suggestions', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Filter suggestions' }).fill('unresolved');
  await expect(page.locator('.ai-options > button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Unresolved payments' }).click();
  const answer = page.locator('.ai-response [role=status]');
  await expect(answer).toContainText('Unresolved payments');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toEqual(await answer.innerText());
  await page.getByRole('button', { name: 'Edit question' }).click();
  await expect(page.locator('#assistant-question')).toHaveValue('Unresolved payments');
  await page.locator('#assistant-question').fill('Unsaved question');
  await page.locator('.answer-tools').getByRole('button', { name: 'Check again' }).click();
  await expect(answer).toHaveCount(2);
  await expect(page.locator('#assistant-question')).toHaveValue('Unsaved question');
  await page.locator('.answer-tools').last().getByRole('button', { name: 'Payments & receipts' }).click();
  await expect(page.getByRole('heading', { name: 'Payments & receipts' })).toBeVisible();
  await expect(page.getByText(/Stripe and Razorpay are not connected/)).toBeVisible();
});
