import { createContext, useContext, useState, type Dispatch, type SetStateAction } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Alert, Config, Draft, User, Visit } from './types';

const sessionKey = 'hs-clinic-session';
export const token = () => sessionStorage.getItem(sessionKey);
const exampleKey = 'hs-example';
export const apiRoot = () => (sessionStorage.getItem(exampleKey) === '1' ? '/demo' : '');
export function saveSession(value: string, demo = false) {
  if (demo) sessionStorage.setItem(exampleKey, '1');
  else sessionStorage.removeItem(exampleKey);
  sessionStorage.setItem(sessionKey, value);
}
export function endSession() {
  sessionStorage.removeItem('hs-stripe-return');
  sessionStorage.removeItem(sessionKey);
  sessionStorage.removeItem(exampleKey);
}

export async function api<T>(
  path: string,
  data?: unknown,
  method = data === undefined ? 'GET' : 'POST',
  access?: string,
  root = apiRoot(),
): Promise<T> {
  const headers: Record<string, string> = {};
  const originalSession = token();
  if (originalSession) headers.Authorization = 'Bearer ' + originalSession;
  if (access) headers['X-Clinic-Access'] = access;
  const binary = data instanceof Blob;
  if (data !== undefined)
    headers['Content-Type'] = binary ? 'application/octet-stream' : 'application/json';
  const response = await fetch(root + '/api' + path, {
    headers,
    method,
    body: binary ? data : JSON.stringify(data),
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (response.status === 401 && originalSession && originalSession === token())
    window.dispatchEvent(new Event('clinic-expired'));
  if (!response.ok || result === null)
    throw new Error(result?.message || 'Clinic unavailable. Please retry.');
  return result as T;
}
export function useData<T>(path: string, interval = 10000, enabled = true) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api<T>(path),
    refetchInterval: interval || false,
    enabled,
    retry: false,
  });
}
export function useAction() {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      await client.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again');
      await client.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error, clear: () => setError('') };
}
export const Clinic = createContext<{
  me: User;
  visits: Visit[];
  retryVisits?: () => void;
  config: Config;
  edits: Map<string, Draft>;
  messageDrafts: Map<string, string>;
  visitNote: string;
  setVisitNote: Dispatch<SetStateAction<string>>;
  alerts: Alert[];
  go: (path: string) => void;
  open: (v: Visit) => void;
} | null>(null);
export const useClinic = () => useContext(Clinic)!;
export const dateInClinic = (at: string | number) =>
  new Date((typeof at === 'string' ? Date.parse(at) : at) + 19800000).toISOString().slice(0, 10);
export const today = (plus = 0) => dateInClinic(Date.now() + plus * 86400000);
export const when = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
) => new Intl.DateTimeFormat('en-IN', { ...opts, timeZone: 'Asia/Kolkata' }).format(new Date(iso));
export const time = (iso: string) => when(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const stamp = (iso: string) => when(iso, { day: 'numeric', month: 'short' }) + ' · ' + time(iso);
export const money = (amount: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    amount / 100,
  );
export const active = (v: Visit) => ['confirmed', 'reserved', 'in-progress'].includes(v.status);
export const noCharge = (v: Visit) => !v.receipt && ['cancelled', 'expired', 'missed'].includes(v.status);
export const upcoming = (rows: Visit[]) =>
  rows
    .filter(active)
    .sort(
      (a, b) =>
        Number(b.status === 'in-progress') - Number(a.status === 'in-progress') ||
        a.start.localeCompare(b.start),
    );
export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll('-', ' ');
export const appointment = (id: string, action = '') =>
  '/appointments/' + id + (action ? '/' + action : '');
export function notificationTarget(a: Alert) {
  if (a.kind === 'medicine') return a.doseId ? 'medicines?entry=' + a.doseId : 'medicines';
  return (a.kind === 'message' ? 'messages?visit=' : 'visit/') + a.visitId;
}
// Match the server's visit window, including the early-access example workspace.
export const roomOpen = (v: Visit, config: Config) =>
  ['confirmed', 'in-progress'].includes(v.status) &&
  (config.sandbox || Math.abs(Date.parse(v.start) - Date.now()) < 3600000);
