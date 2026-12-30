import { randomUUID } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import { route, check } from './common.js';

const review = new Schema(
  {
    owner: String,
    role: String,
    revision: String,
    at: { type: Date, expires: 604800 },
    rows: [new Schema({ key: String, total: Number, at: Date }, { _id: false })],
  },
  { versionKey: false },
);
review.index({ owner: 1, role: 1 }, { unique: true });
const Review = mongoose.model('WorklistReview', review);
const step = z.strictObject({ revision: z.string().uuid().nullable(), restart: z.boolean().optional() });
const current = (u) => ({ owner: u.id, role: u.role });
const conflict = 'Review changed. Check the latest progress and try again.';
export function checkpointRoutes(api, limit, checks, openTools) {
  function view(user, doc) {
    const keys = checks[user.role];
    const rows = (doc?.rows ?? []).filter((row) => keys.includes(row.key));
    return { revision: doc?.revision ?? null, rows, total: keys.length };
  }
  async function load(user) {
    return Review.findOne({ ...current(user), at: { $gt: new Date(Date.now() - 604800000) } }).lean();
  }
  api.get(
    '/agent/checkpoint',
    route(async (req, res) => res.json(view(req.user, await load(req.user)))),
  );
  api.post(
    '/agent/checkpoint',
    limit,
    route(async (req, res) => {
      const user = req.user;
      const { revision, restart } = step.parse(req.body);
      const prior = view(user, await load(user));
      check(revision === prior.revision, 409, conflict);
      const rows = restart ? [] : prior.rows;
      const remaining = checks[user.role].filter((key) => !rows.some((row) => row.key === key));
      check(remaining.length, 409, 'Review complete. Start a new review to refresh counts.');
      const inspect = openTools(user, false);
      for (const key of remaining.slice(0, 3)) {
        const { total } = await inspect(key);
        rows.push({ key, total, at: new Date() });
      }
      // Compare and swap. Duplicate requests never advance a second batch.
      const where = revision ? { revision } : { at: { $lte: new Date(Date.now() - 604800000) } };
      try {
        const saved = await Review.findOneAndUpdate(
          { ...current(user), ...where },
          { $set: { ...current(user), rows, revision: randomUUID(), at: new Date() } },
          { upsert: !revision, new: true },
        ).lean();
        check(saved, 409, conflict);
        res.json(view(user, saved));
      } catch (e) {
        if (e.code === 11000) check(false, 409, conflict);
        throw e;
      }
    }),
  );
}
