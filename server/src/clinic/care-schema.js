import { Schema } from 'mongoose';

const medicine = new Schema(
  { name: String, instructions: String, times: [String], start: String, days: Number },
  { _id: false },
);
const note = new Schema(
  {
    summary: String,
    instructions: String,
    followUp: String,
    medicines: [medicine],
    revision: Number,
    signedAt: Date,
    signedBy: String,
    source: String,
    references: [String],
  },
  { _id: false },
);
const dose = new Schema(
  {
    id: String,
    at: Date,
    name: String,
    instructions: String,
    status: String,
    reportedAt: Date,
    changes: [new Schema({ from: String, to: String, at: Date }, { _id: false })],
    remindAt: Date,
    notifiedAt: Date,
    revision: Number,
  },
  { _id: false },
);
export const careFields = {
  preparation: new Schema(
    { title: String, documentDate: String, reference: String, body: String, filedAt: Date },
    { _id: false },
  ),
  revision: { type: Number, default: 0 },
  draft: note,
  records: [note],
  doses: [dose],
  consent: { type: Boolean, default: false },
  transcript: [new Schema({ speaker: String, text: String, at: Date }, { _id: false })],
  followUp: {
    type: new Schema({ date: String, status: String, visitId: String, requestedAt: Date }, { _id: false }),
  },
  nextReminder: Date,
  messages: [new Schema({ sender: String, name: String, body: String, at: Date }, { _id: false })],
};
