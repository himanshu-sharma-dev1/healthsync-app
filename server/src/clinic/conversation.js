import { attendance } from './investigation.js';
import { z } from 'zod';
import { conversation } from './identity.js';
import { allow, route, clinicDate, nextDate } from './common.js';
import { loadVisit } from './visits.js';
import { followUpFor } from './follow-ups.js';

const phrases = {
  missed: ['show only missed visits', 'only missed', 'सिर्फ छूटे हुए दिखाओ'],
  previous: ['what about last week', 'previous seven days', 'पिछले सात दिन'],
  week: ['इस हफ्ते कितने फॉलो-अप छूटे', 'इस सप्ताह कितने फॉलो-अप छूटे'],
  upcoming: [
    'आज की अपॉइंटमेंट',
    'आज के अपॉइंटमेंट',
    'आज की अपॉइंटमेंट दिखाओ',
    'aaj ki appointments',
    'aaj ki appointment',
    'aaj ke appointments',
    'appointments today',
  ],
  next: [
    'मेरी अगली अपॉइंटमेंट कब है',
    'अगली अपॉइंटमेंट',
    'मेरी अगली अपॉइंटमेंट',
    'meri agli appointment kab hai',
    'agli appointment',
  ],
  tomorrow: ['आने वाले कल की अपॉइंटमेंट', 'appointments tomorrow'],
  followup: [
    'फॉलो अप',
    'फॉलो-अप',
    'मेरे फॉलो-अप',
    'कौन से फॉलो-अप बाकी हैं',
    'pending follow ups dikhao',
    'follow up kab hai',
  ],
  instructions: [
    'डॉक्टर के निर्देश',
    'मेरे डॉक्टर के निर्देश',
    'पिछले निर्देश दिखाओ',
    'doctor ke nirdesh',
    'doctor ki instructions',
  ],
  medicines: [
    'दवा के रिमाइंडर',
    'आज की दवाओं के रिमाइंडर',
    'दवा की याद दिलाने वाली सूची',
    'dawa ke reminders',
  ],
  taken: ['आज मैंने कौन सी दवाएं लीं', 'आज ली गई दवाएं', 'आज ली गई दवाएँ', 'aaj li gayi dawaiyan'],
  skipped: ['आज छोड़ी गई दवाएं', 'आज छूटी दवाएं', 'aaj chhodi gayi dawaiyan'],
  replies: [
    'किन संदेशों का जवाब देना है',
    'अनुत्तरित संदेश',
    'कौन से संदेश बाकी हैं',
    'pending messages dikhao',
  ],
  drafts: ['बिना हस्ताक्षर के नोट', 'अधूरे नोट', 'adhure notes'],
  activity: ['आज की विज़िट', 'आज की विजिट', 'aaj ki visits'],
  cancellations: ['रद्द अपॉइंटमेंट', 'रद्द हुई अपॉइंटमेंट', 'cancel hui appointments'],
  owner: [
    'इसकी जिम्मेदारी किसकी है',
    'इसका जिम्मेदार कौन है',
    'किसे सौंपा गया है',
    'iska owner kaun hai',
    'who owns this',
    'who owns this case',
    'who is assigned',
  ],
  booking: [
    'क्या यह बुक है',
    'क्या फॉलो-अप बुक है',
    'kya ye book hai',
    'is it booked',
    'is the follow-up booked',
    'is this booked',
  ],
};
const lookup = new Map(Object.entries(phrases).flatMap(([intent, list]) => list.map((q) => [q, intent])));
const relative = new Map(
  Object.entries({
    today: ['today', 'what about today', 'and today', 'आज', 'आज का', 'और आज', 'aur aaj'],
    tomorrow: [
      'tomorrow',
      'and tomorrow',
      'what about tomorrow',
      'आने वाला कल',
      'और आने वाला कल',
      'aur kal aane wala',
    ],
    yesterday: [
      'yesterday',
      'and yesterday',
      'what about yesterday',
      'बीता कल',
      'बीते कल का',
      'और बीता कल',
      'beeta kal',
    ],
    repeat: [
      'check again',
      'refresh that',
      'show that again',
      'फिर से देखो',
      'दोबारा जांचें',
      'phir se dekho',
    ],
  }).flatMap(([intent, list]) => list.map((q) => [q, intent])),
);
const titles = {
  upcoming: 'अपॉइंटमेंट',
  followup: 'बाकी फॉलो-अप',
  medicines: 'बिना रिपोर्ट के रिमाइंडर',
  taken: 'ली गई दर्ज दवाएं',
  skipped: 'छोड़ी गई दर्ज दवाएं',
  replies: 'जवाब की प्रतीक्षा वाले संदेश',
  drafts: 'बिना हस्ताक्षर के नोट',
  activity: 'विज़िट',
  cancellations: 'रद्द अपॉइंटमेंट',
  instructions: 'डॉक्टर के निर्देश',
  attendance: 'फॉलो-अप की उपस्थिति',
  case: 'चुनी हुई विज़िट',
};
const english = {
  upcoming: 'Appointments',
  followup: 'Follow-ups',
  medicines: 'Medication reminders',
  taken: 'Reported taken',
  skipped: 'Reported skipped',
  replies: 'Unanswered messages',
  drafts: 'Unsigned notes',
  activity: 'Visit activity',
  cancellations: 'Cancellations',
  instructions: 'Signed instructions',
  attendance: 'Follow-up attendance',
  case: 'Selected visit',
};
const dateTopics = ['upcoming', 'followup', 'medicines', 'replies', 'activity', 'cancellations'];
export function parseTurn(input) {
  const q = input
    .trim()
    .toLowerCase()
    .replace(/[?।.!]+$/u, '')
    .trim()
    .replace(/\s+/g, ' ');
  const intent = lookup.get(q),
    relativeDay = relative.get(q);
  return {
    intent,
    relativeDay,
    hindi:
      /[\u0900-\u097f]/u.test(q) ||
      Boolean(
        (intent || relativeDay) &&
          !/^(show only |only missed|previous seven |appointments |who |is |today|yesterday|tomorrow|check again|refresh that|show that again|and |what about )/.test(
            q,
          ),
      ),
  };
}
export function contextFor(topic, message) {
  if (!Object.hasOwn(english, topic) || topic === 'case') return null;
  const filter =
    topic === 'medicines'
      ? /\bskipp?ed\b/i.test(message)
        ? 'skipped'
        : /\b(taken|took|logged|take)\b/i.test(message)
          ? 'taken'
          : ''
      : topic === 'upcoming' && /\bnext\b/i.test(message)
        ? 'next'
        : topic === 'followup' && /\b(help|missed)\b/i.test(message)
          ? message.match(/\b(help|missed)\b/i)[1].toLowerCase()
          : '';
  return { topic, filter, day: message.toLowerCase().match(/\b(today|tomorrow|yesterday)\b/)?.[0] };
}
export function contextRoutes(api) {
  api.get(
    '/ai/context',
    route(async (req, res) => {
      const c = await conversation(req);
      if (!c) return res.json({});
      const key = titles[c.filter] ? c.filter : c.topic;
      const v = c.visitId ? await loadVisit(req.user, c.visitId) : null;
      const suffix = v ? ' · ' + v.patient.name + ' · ' + v.date + ' ' + v.time : '';
      res.json({
        topic: c.topic,
        label: english[key] + suffix,
        hi: titles[key] + suffix,
        day: c.day,
        dates: dateTopics.includes(c.topic),
      });
    }),
  );
  api.delete(
    '/ai/context',
    route(async (req, res) => {
      await conversation(req, null);
      res.sendStatus(204);
    }),
  );
  api.post(
    '/ai/context',
    allow('admin', 'doctor'),
    route(async (req, res) => {
      const { visitId } = z.strictObject({ visitId: z.string() }).parse(req.body);
      await loadVisit(req.user, visitId);
      await conversation(req, { topic: 'case', visitId });
      res.sendStatus(204);
    }),
  );
}
export async function resolveTurn(req, message, allowed) {
  const { intent, relativeDay, hindi } = parseTurn(message);
  const unknown = (en, hi) => ({ reply: { topic: 'unknown', text: hindi ? hi : en, sources: [] } });
  if (!intent && !relativeDay) {
    if (hindi)
      return unknown('', 'कृपया नीचे दिए गए प्रश्नों में से चुनें। इलाज से जुड़े सवाल अपने डॉक्टर से पूछें।');
    return;
  }
  const prior =
    relativeDay || ['owner', 'booking', 'missed', 'previous'].includes(intent)
      ? await conversation(req)
      : null;
  if (
    ['week', 'missed', 'previous'].includes(intent) ||
    (relativeDay === 'repeat' && prior?.topic === 'attendance')
  ) {
    if (!['admin', 'doctor'].includes(req.user.role) || (intent !== 'week' && prior?.topic !== 'attendance'))
      return unknown('Ask about follow-up attendance first.', 'पहले फॉलो-अप की उपस्थिति के बारे में पूछें।');
    const filter = intent === 'week' ? 'missed' : intent || prior.filter;
    const reply = await attendance(req.user, filter || (hindi ? 'missed' : undefined), hindi);
    await conversation(req, { topic: 'attendance', filter });
    return { reply };
  }
  if (intent === 'owner' || intent === 'booking' || (relativeDay === 'repeat' && prior?.topic === 'case')) {
    if (!prior?.visitId || !['doctor', 'admin'].includes(req.user.role))
      return unknown('Select a case in Care coordination first.', 'पहले देखभाल सूची में एक विज़िट चुनें।');
    const v = await loadVisit(req.user, prior.visitId);
    const f = followUpFor(v);
    const owner = f?.outreach.owner?.name;
    const label = v.patient.name + ' · ' + v.date + ' ' + v.time;
    const parts = [];
    if (!f) parts.push(hindi ? 'इस विज़िट में फॉलो-अप दर्ज नहीं है।' : 'No follow-up recorded.');
    else {
      if (intent !== 'booking')
        parts.push(
          owner
            ? (hindi ? 'जिम्मेदारी · ' : 'Outreach owner · ') + owner
            : hindi
              ? 'किसी को नहीं सौंपा गया।'
              : 'No assigned outreach owner.',
        );
      if (intent !== 'owner')
        parts.push(
          f.bookedDate
            ? (hindi
                ? { reserved: 'अस्थायी आरक्षण', scheduled: 'बुक', attended: 'पूरी हुई' }[f.status] || f.status
                : f.status) +
                ' · ' +
                f.bookedDate +
                ' ' +
                f.bookedTime +
                ' IST'
            : hindi
              ? 'कोई जुड़ी बुकिंग नहीं है।'
              : 'No linked booking.',
        );
    }
    return { reply: { topic: 'case', text: parts.join(' '), sources: [{ id: v.id, label }] } };
  }
  const context = relativeDay
    ? prior
    : {
        topic:
          { taken: 'medicines', skipped: 'medicines', next: 'upcoming', tomorrow: 'upcoming' }[intent] ||
          intent,
        filter: ['next', 'taken', 'skipped'].includes(intent) ? intent : '',
        day:
          intent === 'tomorrow'
            ? 'tomorrow'
            : ['activity', 'upcoming', 'taken', 'skipped', 'medicines'].includes(intent)
              ? 'today'
              : undefined,
      };
  if (
    !context ||
    !allowed.includes(context.topic) ||
    (relativeDay && relativeDay !== 'repeat' && !dateTopics.includes(context.topic))
  )
    return unknown(
      'Choose a supported worklist before asking a follow-up.',
      'पहले अपनी भूमिका के लिए उपलब्ध सूची चुनें।',
    );
  if (relativeDay && relativeDay !== 'repeat') {
    context.day = relativeDay;
    if (context.filter === 'next') context.filter = '';
  }
  const query = [context.topic, context.filter, context.day].filter(Boolean).join(' ');
  return { topic: context.topic, query, hindi, context };
}
export function localize(reply, context) {
  const { topic, filter, day } = context;
  const date = day ? nextDate(clinicDate(), { today: 0, tomorrow: 1, yesterday: -1 }[day]) : '';
  const name = titles[filter] || titles[topic];
  const n = reply.count ?? reply.sources.length;
  const text =
    topic === 'instructions'
      ? reply.quote
        ? 'हस्ताक्षरित निर्देश मूल भाषा में दिए गए हैं।'
        : 'हस्ताक्षरित निर्देश नहीं मिले।'
      : [
          name,
          date ? date + ' IST' : '',
          n + ' परिणाम',
          n > 8 ? 'पहले 8 दिखाए गए हैं' : '',
          topic === 'medicines' ? 'ये आपकी दर्ज की गई प्रविष्टियाँ हैं।' : '',
        ]
          .filter(Boolean)
          .join(' · ');
  return { ...reply, text };
}
