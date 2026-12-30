import mongoose, { Schema } from 'mongoose';
import { route } from './common.js';

// Only counters and bounded step metadata survive a run. Refreshing a briefing always re-reads authorized
// records. Historical entries cannot be used to replay a document or an action.
const retention = 7 * 24 * 3600;
const schema = new Schema(
  {
    owner: String,
    role: String,
    focus: String,
    engine: String,
    sampleOnly: Boolean,
    fallback: Boolean,
    at: { type: Date, expires: retention },
    elapsedMs: Number,
    calls: Number,
    tokens: new Schema(
      { input: Number, output: Number, total: Number, measuredCalls: Number },
      { _id: false },
    ),
    trace: {
      type: [
        new Schema(
          {
            kind: String,
            key: String,
            status: String,
            elapsedMs: Number,
            total: Number,
            tokens: Number,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    incomplete: Boolean,
    counts: [new Schema({ key: String, total: Number }, { _id: false })],
  },
  { versionKey: false },
);
schema.index({ owner: 1, role: 1, at: -1 });
const Run = mongoose.model('ClinicBriefing', schema);
const scope = (user) => ({
  owner: user.id,
  role: user.role,
  at: { $gt: new Date(Date.now() - 1000 * retention) },
});

export function usageMeter() {
  let calls = 0;
  const tokens = { input: 0, output: 0, total: 0, measuredCalls: 0 };
  const report = (usage) => {
    if (!Number.isSafeInteger(usage?.totalTokenCount) || usage.totalTokenCount < 0) return;
    tokens.total += usage.totalTokenCount;
    for (const [name, key] of [
      ['input', 'promptTokenCount'],
      ['output', 'candidatesTokenCount'],
    ]) {
      if (Number.isSafeInteger(usage[key]) && usage[key] >= 0) tokens[name] += usage[key];
    }
    tokens.measuredCalls += 1;
  };
  return {
    ask: (decide, input) => {
      calls += 1;
      return decide(input, report);
    },
    stats: () => ({ calls, tokens: tokens.measuredCalls ? tokens : undefined }),
  };
}
export async function remember(user, result) {
  const { focus, sampleOnly, engine, at, elapsedMs, fallback, calls, tokens } = result;
  const previous = await Run.findOne({ ...scope(user), focus, sampleOnly })
    .sort({ at: -1 })
    .select('counts at')
    .lean();
  const counts = result.cards.map(({ key, total }) => ({ key, total }));
  await Run.create({
    owner: user.id,
    role: user.role,
    focus,
    sampleOnly,
    engine,
    at,
    elapsedMs,
    fallback,
    calls,
    tokens,
    trace: result.trace,
    incomplete: result.incomplete,
    counts,
  });
  if (previous) {
    result.comparedAt = previous.at;
    for (const card of result.cards) {
      const before = previous.counts.find((c) => c.key === card.key);
      if (before) card.change = card.total - before.total;
    }
  }
}
export function historyRoute(api) {
  api.get(
    '/agent/runs',
    route(async (req, res) => {
      res.json(await Run.find(scope(req.user)).sort({ at: -1 }).limit(8).select('-_id -owner -role').lean());
    }),
  );
}
