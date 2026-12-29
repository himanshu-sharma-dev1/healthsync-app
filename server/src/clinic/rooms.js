import { Server } from 'socket.io';
import { z } from 'zod';
import { identify } from './identity.js';
import { allow, check, route } from './common.js';
import { loadVisit, scope, Visit } from './visits.js';

// Transport settings are disclosed only to the two visit participants. Never
// send a relay's administrative or server-side credential to the browser.
export function readIceServers(raw) {
  if (!raw) return [];
  const url = z
    .string()
    .max(512)
    .regex(/^(stun|turn|turns):[^\s/@]+$/);
  const entry = z
    .object({
      urls: z.union([url, z.array(url).min(1).max(8)]),
      username: z.string().min(1).max(512).optional(),
      credential: z.string().min(1).max(512).optional(),
    })
    .strict()
    .refine((v) => ![v.urls].flat().some((x) => x.startsWith('turn')) || !!(v.username && v.credential));
  try {
    return z.array(entry).max(10).parse(JSON.parse(raw));
  } catch {
    throw new Error('Invalid CLINIC_ICE_SERVERS. See docs/CLINIC.md.');
  }
}

async function room(user, id, sandbox) {
  check(user && ['patient', 'doctor'].includes(user.role), 403, 'Participant access required');
  const v = await loadVisit(user, id);
  check(['confirmed', 'in-progress'].includes(v.status), 409, 'This room is closed');
  check(sandbox || Math.abs(v.start - Date.now()) < 3600000, 409, 'Room outside consultation window');
  return { id: v.id, consent: v.consent, status: v.status };
}

const signal = z.union([
  z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(48000) }),
  z.object({
    candidate: z.string().max(4096),
    sdpMid: z.string().nullable(),
    sdpMLineIndex: z.number().nullable(),
    usernameFragment: z.string().nullable().optional(),
  }),
]);

export function rooms(server, api, { sandbox, iceServers = [], basePath = '' }) {
  const occupants = new Map();
  const otherKey = (id, role) => id + ':' + (role === 'patient' ? 'doctor' : 'patient');
  const media = z.strictObject({ mic: z.boolean(), camera: z.boolean(), sharing: z.boolean() });
  api.get(
    '/video/presence',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const ids = Array.from(occupants.values())
        .filter((socket) => socket.data.user.role !== req.user.role)
        .map((socket) => socket.data.id);
      if (!ids.length) return res.json([]);
      const active = await Visit.find({
        ...scope(req.user),
        _id: { $in: ids },
        status: { $in: ['confirmed', 'in-progress'] },
      }).select('_id');
      res.json(active.map((v) => v.id));
    }),
  );
  api.post(
    '/video/create-room',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      res.json({ ...(await room(req.user, req.body.appointmentId, sandbox)), iceServers });
    }),
  );
  api.get(
    '/video/room/:id',
    allow('patient', 'doctor'),
    route(async (req, res) => {
      const state = await room(req.user, req.params.id, sandbox);
      res.json({ ...state, peerPresent: occupants.has(otherKey(state.id, req.user.role)) });
    }),
  );

  const io = new Server(server, {
    path: basePath + '/socket.io',
    serveClient: false,
    maxHttpBufferSize: 65000,
    transports: ['websocket'],
  });
  io.use(async (socket, next) => {
    try {
      const { token, id } = socket.handshake.auth;
      const user = await identify(token);
      const state = await room(user, id, sandbox);
      socket.data = { id: state.id, user };
      next();
    } catch {
      next(new Error('Please sign in and open a confirmed visit.'));
    }
  });
  io.on('connection', (socket) => {
    const { id, user } = socket.data;
    const key = id + ':' + user.role;
    const other = otherKey(id, user.role);
    if (occupants.has(key)) {
      socket.emit('closed', 'This visit is already open in another tab.');
      return socket.disconnect(true);
    }
    occupants.set(key, socket);
    const peer = () => occupants.get(other);
    socket.on('disconnect', () => {
      occupants.delete(key);
      peer()?.emit('left');
    });
    socket.on('signal', (data) => {
      const result = signal.safeParse(data);
      if (result.success) peer()?.emit('signal', result.data);
    });
    socket.on('media', (data) => {
      const parsed = media.safeParse(data);
      if (parsed.success) peer()?.emit('media', parsed.data);
    });
    // Only the clinician offers. WebRTC reports actual media state on each client.
    if (peer()) {
      socket.emit('ready');
      peer().emit('ready');
    }
  });
  const checkPresence = setInterval(async () => {
    for (const socket of occupants.values()) {
      try {
        const { token, id } = socket.handshake.auth;
        const current = await room(await identify(token), id, sandbox);
        socket.emit('state', current);
      } catch {
        socket.emit('closed', 'Consultation ended or access changed.');
        socket.disconnect(true);
      }
    }
  }, 4000);
  checkPresence.unref();
  return {
    notifyConsent(id, enabled) {
      for (const role of ['patient', 'doctor']) occupants.get(id + ':' + role)?.emit('consent', enabled);
    },
    async close() {
      clearInterval(checkPresence);
      await io.close();
    },
  };
}
