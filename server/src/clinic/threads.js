import mongoose, { Schema } from 'mongoose';
import { check, route, validId } from './common.js';
import { conversation, loginScope } from './identity.js';

// Only the server can append an answer. Shared demo visitors never share transcripts.
const schema = new Schema(
  {
    owner: String,
    role: String,
    login: String,
    title: String,
    updated: Date,
    expires: { type: Date, expires: 0 },
    context: Schema.Types.Mixed,
    turns: [new Schema({ question: String, answer: Schema.Types.Mixed, at: Date }, { _id: false })],
  },
  { optimisticConcurrency: true },
);
schema.index({ owner: 1, role: 1, login: 1, updated: -1 });
const Thread = mongoose.model('AssistantThread', schema);
const scope = (req) => ({
  owner: req.user.id,
  role: req.user.role,
  login: req.user.clinicDemo ? loginScope(req) : 'personal',
});
const visible = (req) => ({ ...scope(req), expires: { $gt: new Date() } });
async function load(req, id) {
  const doc = await Thread.findOne({ ...visible(req), _id: validId(id) });
  check(doc, 404, 'Conversation unavailable.');
  return doc;
}
export async function beginThread(req, id) {
  if (!id) return;
  if (id === 'new' || id === 'case') {
    const context = id === 'case' ? await conversation(req) : null;
    if (id === 'case') check(context?.topic === 'case', 409, 'Select the visit again.');
    req.thread = new Thread({ ...scope(req), context });
  } else req.thread = await load(req, id);
}
export async function saveTurn(req, question, answer) {
  const t = req.thread;
  if (!t) return answer;
  const at = new Date();
  if (!t.title) t.title = question.slice(0, 90);
  t.updated = at;
  t.expires = new Date(+at + (req.user.clinicDemo ? 12 : 168) * 3600000);
  t.turns.push({ question, answer, at });
  t.turns = t.turns.slice(-30);
  try {
    await t.save();
  } catch (e) {
    if (e instanceof mongoose.Error.VersionError)
      check(false, 409, 'Conversation changed. Reopen it before continuing.');
    throw e;
  }
  return { ...answer, threadId: t.id, at };
}
export function threadRoutes(api) {
  api.get(
    '/ai/threads',
    route(async (req, res) => {
      const docs = await Thread.find(visible(req))
        .sort({ updated: -1 })
        .select('title updated')
        .limit(60)
        .lean();
      res.json(docs.map(({ _id, title, updated }) => ({ id: _id, title, updated })));
    }),
  );
  api.get(
    '/ai/threads/:id',
    route(async (req, res) => {
      const t = await load(req, req.params.id);
      res.json({ turns: t.turns });
    }),
  );
  api.delete(
    '/ai/threads/:id',
    route(async (req, res) => {
      const row = await Thread.deleteOne({ ...visible(req), _id: validId(req.params.id) });
      check(row.deletedCount, 404, 'Conversation unavailable.');
      res.sendStatus(204);
    }),
  );
}
