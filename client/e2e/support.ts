import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { Visit, Doctor, User, Draft } from '../src/clinic/types';

export const clinicDay = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000).toISOString().slice(0, 10);

export async function loginDemo(page: Page, role: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: role + ' portal' }).click();
  await page.getByRole('button', { name: 'Open sandbox' }).click();
  await expect(page.locator('.workspace h1')).toBeVisible();
}

export async function sampleVisit(
  request: APIRequestContext,
  firstName: string,
  day: number,
  time = '11:30',
) {
  const email = randomUUID() + '@example.test',
    password = randomUUID();
  const create = async (path: string, data: unknown, headers = {}) => {
    const result = await request.post('/api/' + path, { headers, data });
    expect(result.ok(), path + ' ' + result.status()).toBeTruthy();
    return result.json();
  };
  const user = (await create('auth/register', { firstName, lastName: 'Kapoor', email, password })) as {
    token: string;
    user: User;
  };
  const headers = { Authorization: 'Bearer ' + user.token };
  const doctorSession = await create('auth/demo', { role: 'doctor' });
  const staff = { Authorization: 'Bearer ' + doctorSession.token };
  const doctors = (await (await request.get('/api/doctors', { headers })).json()) as Doctor[];
  const make = async (
    day: number,
    time: string,
    doctorId = doctors.find((d) => d.name === 'Aditi Rao')!.id,
  ) => {
    const { appointment } = await create(
      'appointments',
      {
        doctorId,
        date: clinicDay(day),
        time,
        requestId: randomUUID(),
        symptoms: 'Fictional visit with ' + firstName,
      },
      headers,
    );
    return (await create(
      'appointments/' + appointment.id + '/pay',
      { requestId: randomUUID(), scenario: 'approved' },
      headers,
    )) as Visit;
  };
  const visit = await make(day, time);
  const update = (id: string, action: string, data: unknown = {}) =>
    create('appointments/' + id + '/' + action, data, staff) as Promise<Visit>;
  const sign = async (override: Partial<Draft> = {}, id = visit.id) => {
    await update(id, 'start');
    const v = await update(id, 'draft', {
      revision: 0,
      summary: 'Fictional signed summary',
      instructions: 'Sample private instructions',
      medicines: [],
      followUp: '',
      ...override,
    });
    return update(id, 'sign', { revision: v.revision });
  };
  const login = async (p: Page) => {
    await p.goto('/login');
    await p.getByRole('button', { name: 'Sign in' }).click();
    const form = p.locator('form');
    await form.getByLabel('Email address').fill(email);
    await form.getByLabel('Password').fill(password);
    await form.getByRole('button', { name: 'Sign in' }).click();
    await expect(p.locator('.workspace h1')).toBeVisible();
  };
  return { make, sign, update, visit, login, doctors, user: user.user };
}
