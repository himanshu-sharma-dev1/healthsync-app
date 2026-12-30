import { beginThread, saveTurn } from './threads.js';
import { checkpointRoutes } from './checkpoints.js';
import { coordinationRoute } from './coordination.js';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { route, clinicDate, check } from './common.js';
import { Visit, scope, linkRechecks } from './visits.js';
import { followUpFor } from './follow-ups.js';
import { careTasks } from './continuity.js';
import { historyRoute, remember, usageMeter } from './briefing-history.js';
import { model } from './gemini.js';

const checks = {
  patient: ['upcoming', 'reminders', 'labs', 'pickup', 'rechecks', 'messages', 'payments'],
  doctor: ['waiting', 'drafts', 'labs', 'outreach', 'rechecks', 'messages', 'pickup'],
  admin: ['waiting', 'payments', 'outreach', 'deliveries', 'unsigned', 'rechecks', 'labs', 'pickup'],
  lab: ['orders', 'processing', 'rejected', 'verified'],
  pharmacy: ['ready', 'partial', 'held'],
};
const labels = {
  upcoming: 'Confirmed visits',
  reminders: 'Reminders to log today',
  waiting: 'Checked in and waiting',
  drafts: 'Notes to sign',
  labs: 'Reports to review',
  pickup: 'Open pharmacy handoffs',
  unsigned: 'Visits with unsigned notes',
  outreach: 'Follow-ups needing attention',
  deliveries: 'Notifications to review',
  rechecks: 'Follow-ups to arrange',
  payments: 'Payments to check',
  messages: 'Conversations awaiting a reply',
  orders: 'New orders',
  processing: 'Lab work in progress',
  rejected: 'Rejected orders',
  verified: 'Awaiting doctor review',
  ready: 'Ready to fill',
  partial: 'Partial fills',
  held: 'Awaiting stock',
};
const focusSchema = z.strictObject({
  thread: z.string().min(1).optional(),
  focus: z.enum(['shift', 'handoffs', 'outstanding']),
  mode: z.enum(['local', 'examples']).default('local'),
});

// Open each source once per briefing, even when a tool is selected again.
// The model can choose a tool but cannot supply the database scope or a link.
function openTools(user, sampleOnly) {
  const { role } = user;
  let tasks, visits;
  const list = () =>
    (visits ??= Visit.find({ ...scope(user), ...(sampleOnly ? { sample: true } : {}) })
      .select(
        'date time start patient doctor status checkedInAt draft.revision messages.sender followUp followUpOf outreach doses.id doses.at doses.status paymentMethod paymentStatus refundRequested' +
          (role === 'admin' ? ' outbox.status outbox.id' : ''),
      )
      .sort({ start: 1 })
      .then(async (rows) => {
        await linkRechecks(rows);
        return rows;
      }));
  const care = () => (tasks ??= careTasks(user, sampleOnly));
  const fromVisit = (v, path = 'visit/' + v.id) => ({
    label: (role === 'patient' ? 'Dr. ' + v.doctor.name : v.patient.name) + ' · ' + v.date + ' ' + v.time,
    path,
  });
  const staff = ['lab', 'pharmacy'].includes(role);
  const fromTask = (t, item, tab) => ({
    label: (role === 'patient' ? 'Dr. ' + t.doctor : t.patient) + ' · ' + t.status,
    path: (staff ? 'home' : 'care') + '?view=' + tab + '&item=' + item,
  });
  async function run(key) {
    if (['orders', 'labs', 'processing', 'rejected', 'verified'].includes(key)) {
      const statuses = {
        orders: ['ordered'],
        processing: ['accepted', 'collected', 'processing'],
        rejected: ['rejected'],
        verified: ['verified'],
        labs: role === 'patient' ? ['reviewed'] : ['verified', 'rejected'],
      };
      return (await care()).orders
        .filter((t) => statuses[key].includes(t.status))
        .map((t) => fromTask(t, t.id, 'labs'));
    }
    if (['ready', 'partial', 'held', 'pickup'].includes(key)) {
      const status = { ready: 'ready', partial: 'partial', held: 'on hold' };
      return (await care()).medicines
        .filter((t) => (key === 'pickup' ? t.status !== 'fulfilled' : t.status === status[key]))
        .map((t) => fromTask(t, t.visitId + '-' + t.index, 'pharmacy'));
    }
    const rows = await list();
    if (key === 'deliveries')
      return rows.flatMap((v) =>
        v.outbox
          .filter((d) => ['review', 'unavailable'].includes(d.status))
          .map((d) => ({ label: v.date + ' · Delivery ' + d.status, path: 'deliveries?item=' + d.id })),
      );
    if (key === 'outreach')
      return rows.flatMap((v) => {
        const follow = followUpFor(v);
        if (follow?.status !== 'due') return [];
        const { outreach, date, kind, lastIssue } = follow;
        const today = clinicDate();
        if (outreach.nextCheck > today) return [];
        const reason =
          outreach.state === 'requested'
            ? 'Booking help requested'
            : outreach.state === 'waiting'
              ? 'Check response'
              : kind === 'missed' || lastIssue === 'missed'
                ? 'Missed appointment'
                : date < today
                  ? 'Past due'
                  : date === today
                    ? 'Due today'
                    : null;
        return reason
          ? [
              {
                ...fromVisit(v),
                claimId: outreach.owner || sampleOnly ? undefined : v.id,
                label:
                  v.patient.name +
                  ' · ' +
                  reason +
                  ' · ' +
                  date +
                  (outreach.owner ? ' · ' + outreach.owner.name : ''),
              },
            ]
          : [];
      });
    if (key === 'reminders')
      return rows.flatMap((v) =>
        v.doses
          .filter((d) => d.status === 'scheduled' && clinicDate(+d.at) === clinicDate())
          .map((d) => ({
            label:
              'Reminder · ' +
              d.at.toLocaleTimeString('en-IN', {
                timeZone: 'Asia/Kolkata',
                hour: '2-digit',
                minute: '2-digit',
              }),
            path: 'medicines?entry=' + d.id,
          })),
      );
    const predicate = {
      upcoming: (v) => ['confirmed', 'in-progress'].includes(v.status),
      waiting: (v) => v.status === 'confirmed' && !!v.checkedInAt,
      payments: (v) =>
        v.status === 'reserved' ||
        (v.paymentMethod === 'desk' &&
          v.paymentStatus === 'pending' &&
          !['cancelled', 'missed'].includes(v.status)) ||
        v.refundRequested,
      drafts: (v) => !!v.draft,
      unsigned: (v) => !!v.draft,
      messages: (v) =>
        v.messages.length > 0 &&
        v.messages.at(-1).sender !== role &&
        ['confirmed', 'in-progress', 'completed'].includes(v.status),
      rechecks: (v) => followUpFor(v)?.status === 'due',
    }[key];
    return rows
      .filter(predicate)
      .map((v) => fromVisit(v, key === 'messages' ? 'messages?visit=' + v.id : undefined));
  }
  return async (key) => {
    const found = await run(key);
    return {
      key,
      title: key === 'labs' && role === 'patient' ? 'Released results' : labels[key],
      total: found.length,
      sources: found.slice(0, 5),
    };
  };
}

export async function briefing(user, focus, decide, tools = openTools) {
  const role = user.role;
  const allowed = checks[role];
  const started = Date.now();
  const steps = [];
  const meter = usageMeter();
  const cards = new Map();
  const trace = [];
  const unavailable = new Set();
  let inspect = tools(user, Boolean(decide));
  async function read(names) {
    for (const key of names) {
      if (cards.has(key) || unavailable.has(key)) continue;
      for (let attempt = 0; attempt < 2; attempt++) {
        const start = Date.now();
        try {
          const card = await inspect(key);
          cards.set(key, card);
          trace.push({
            kind: 'queue',
            key,
            status: attempt ? 'recovered' : 'ok',
            total: card.total,
            elapsedMs: Date.now() - start,
          });
          break;
        } catch {
          trace.push({ kind: 'queue', key, status: 'failed', elapsedMs: Date.now() - start });
          // A rejected cached query cannot be reused, even for another queue.
          inspect = tools(user, Boolean(decide));
          if (attempt) unavailable.add(key);
        }
      }
    }
  }
  async function plan(step, totals, schema) {
    const start = Date.now();
    const before = meter.stats().tokens?.total ?? 0;
    const event = { kind: 'planner', key: step, status: 'failed' };
    try {
      const raw = await meter.ask(decide, { role, focus, step, allowed, totals });
      event.status = 'invalid';
      const validated = schema.parse(raw);
      event.status = 'ok';
      return validated;
    } finally {
      event.elapsedMs = Date.now() - start;
      const after = meter.stats().tokens;
      if (after && after.total > before) event.tokens = after.total - before;
      trace.push(event);
    }
  }
  let first,
    fallback = false;
  if (decide) {
    try {
      const parsed = await plan(
        'plan',
        {},
        z.strictObject({ checks: z.array(z.enum(allowed)).min(1).max(8) }),
      );
      const chosen = [...new Set(parsed.checks)].slice(0, 3);
      steps.push({ label: 'Selected read-only tools', keys: chosen });
      await read(chosen);
      const totals = Object.fromEntries([...cards].map(([key, c]) => [key, c.total]));
      steps.push({ label: 'Checked the sample worklists', keys: chosen });
      if (unavailable.size) throw new Error('Incomplete sample counts');
      const follow = await plan(
        'focus',
        totals,
        z.strictObject({ first: z.enum(chosen), also: z.enum(allowed) }),
      );
      first = follow.first;
      await read([follow.also]);
      steps.push({
        label: 'Compared totals and linked the sources',
        keys: [...new Set([first, follow.also])],
      });
      // Empty model selections do not establish an empty worklist.
      if (![...cards.values()].some((card) => card.total > 0)) {
        const remaining = allowed.filter((key) => !cards.has(key));
        if (remaining.length) {
          await read(remaining);
          steps.push({
            label: 'Selected queues were empty. Checked remaining sample worklists.',
            keys: remaining,
          });
        }
      }
      if (!cards.get(first)?.total) first = [...cards.values()].find((card) => card.total > 0)?.key || first;
    } catch {
      fallback = true;
      steps.push({ label: 'Planning interrupted. Using local checks.', keys: [] });
    }
  }
  if (!decide || fallback) {
    const shortlist =
      focus === 'handoffs'
        ? ['outreach', 'labs', 'pickup', 'rechecks', 'messages']
        : focus === 'outstanding'
          ? ['outreach', 'deliveries', 'payments', 'unsigned', 'held', 'drafts', 'partial', 'rejected']
          : [];
    await read([...shortlist.filter((k) => allowed.includes(k)), ...allowed]);
    steps.push({ label: 'Checked local worklists', keys: allowed });
  }
  const rows = [...cards.values()];
  if (first) rows.sort((a, b) => Number(b.key === first) - Number(a.key === first));
  return {
    engine: decide && !fallback ? model : 'local',
    fallback,
    sampleOnly: Boolean(decide),
    focus,
    cards: rows,
    trace,
    incomplete: unavailable.size > 0,
    steps,
    at: new Date(),
    elapsedMs: Date.now() - started,
    ...meter.stats(),
  };
}

export function agentRoutes(api, { sandbox, agentDecide }) {
  historyRoute(api);
  coordinationRoute(api);
  const limit = rateLimit({
    keyGenerator: (req) => req.user.id,
    windowMs: 60000,
    limit: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Wait a minute before running another briefing.' },
  });
  checkpointRoutes(api, limit, checks, openTools);
  api.post(
    '/agent/briefing',
    limit,
    route(async (req, res) => {
      const { focus, mode, thread } = focusSchema.parse(req.body);
      const external =
        mode === 'examples' && sandbox && req.user.clinicDemo && req.user.role !== 'patient' && agentDecide;
      if (thread) {
        check(
          external && ['doctor', 'admin'].includes(req.user.role),
          403,
          'Only staff sample chats support Gemini.',
        );
        await beginThread(req, thread);
      }
      const result = await briefing(req.user, focus, external);
      await remember(req.user, result);
      if (thread) {
        const question = {
          shift: 'Summarize the sample shift',
          handoffs: 'Check sample handoffs',
          outstanding: 'Prioritize outstanding sample work',
        }[focus];
        const answer = {
          topic: 'briefing',
          engine: result.engine,
          fallback: result.fallback,
          trace: result.trace,
          text:
            (result.incomplete ? 'Partial check. ' : '') +
            result.cards.map((c) => c.title + ' · ' + c.total).join('\n'),
          sources: result.cards.flatMap((c) =>
            c.sources.slice(0, 1).map((s) => ({ id: c.key, label: s.label, path: s.path })),
          ),
        };
        req.thread.context = null;
        return res.json(await saveTurn(req, question, answer));
      }
      res.json(result);
    }),
  );
}
