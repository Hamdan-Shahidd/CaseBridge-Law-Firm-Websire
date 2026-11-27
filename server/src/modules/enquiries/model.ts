import { ENQUIRY_SOURCES, ENQUIRY_STATUSES, ENQUIRY_TYPES } from '@casebridge/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

const enquirySchema = new Schema(
  {
    type: { type: String, enum: ENQUIRY_TYPES, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, default: null },
    message: { type: String, required: true },
    source: { type: String, enum: ENQUIRY_SOURCES, default: 'form', required: true },
    status: { type: String, enum: ENQUIRY_STATUSES, default: 'new', required: true },
  },
  { timestamps: true },
);

enquirySchema.index({ createdAt: -1 });
enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ type: 1, createdAt: -1 });

export type Enquiry = InferSchemaType<typeof enquirySchema>;

export const EnquiryModel = model('Enquiry', enquirySchema);
