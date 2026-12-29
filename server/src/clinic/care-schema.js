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
const review = new Schema({ by: String, at: Date, comment: String }, { _id: false });
const report = new Schema(
  { version: Number, text: String, reason: String, by: String, at: Date, review },
  { _id: false },
);
const order = new Schema(
  {
    id: String,
    test: String,
    status: String,
    orderedAt: Date,
    updatedAt: Date,
    reason: String,
    reports: [report],
    history: [new Schema({ status: String, by: String, at: Date, reason: String }, { _id: false })],
  },
  { _id: false },
);
export const careFields = {
  fills: [
    new Schema(
      {
        action: String,
        requestId: String,
        revision: Number,
        line: Number,
        key: String,
        units: Number,
        reason: String,
        by: String,
        at: Date,
      },
      { _id: false },
    ),
  ],
  orders: [order],
  grants: [
    new Schema(
      {
        id: String,
        doctorId: String,
        doctor: String,
        document: String,
        title: String,
        version: Number,
        createdAt: Date,
        expiresAt: Date,
        revokedAt: Date,
        lastOpenedAt: Date,
        opened: { type: Number, default: 0 },
      },
      { _id: false },
    ),
  ],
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
