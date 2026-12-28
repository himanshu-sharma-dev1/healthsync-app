import { z } from 'zod';
import { isObjectIdOrHexString } from 'mongoose';

export const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
export function check(condition, status, message) {
  if (!condition) throw Object.assign(new Error(message), { status, publicMessage: message });
}
export function validId(value) {
  check(typeof value === 'string' && isObjectIdOrHexString(value), 400, 'Invalid record reference');
  return value;
}
export function allow(...roles) {
  return (req, res, next) => {
    check(roles.includes(req.user.role), 403, 'This action is unavailable for your role');
    next();
  };
}
export const short = z.string().trim().min(1).max(120);
export const text = z.string().trim().max(4000);
export const dateOnly = z.iso.date();
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const slotTime = hhmm.refine((t) => t.endsWith(':00') || t.endsWith(':30'));
export const clinicDate = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0, 10);
export const atClinic = (date, time) => new Date(date + 'T' + time + ':00+05:30');
export const nextDate = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const nameOf = (user) => [user.firstName, user.lastName].join(' ');
export const displayUser = (u) => ({ id: String(u._id), name: nameOf(u), role: u.role });
export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof z.ZodError) {
    const fields = [...new Set(err.issues.map((i) => i.path.join('.')).filter(Boolean))];
    return res
      .status(400)
      .json({ message: 'Check the form fields' + (fields.length ? ' — ' + fields.join(', ') : '') });
  }
  if (err.code === 11000 || err.name === 'VersionError') {
    return res.status(409).json({ message: 'This record changed. Refresh and try again.' });
  }
  if (err.publicMessage) return res.status(err.status).json({ message: err.publicMessage });
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(err.status).json({ message: 'Invalid request body' });
  }
  console.error('Clinic request failed', req.method, req.route?.path, err.name, err.code);
  res.status(500).json({ message: 'The operation could not be confirmed. Refresh to check its status.' });
}
