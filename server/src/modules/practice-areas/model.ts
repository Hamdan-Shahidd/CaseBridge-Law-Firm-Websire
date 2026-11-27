import { model, Schema, type InferSchemaType } from 'mongoose';

const practiceAreaSchema = new Schema(
  {
    name: {
      en: { type: String, required: true },
      ur: { type: String, default: null },
    },
    slug: { type: String, required: true, unique: true },
    description: { type: String, required: true },
    order: { type: Number, default: 0, required: true },
    /** Hidden instead of deleted. */
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

practiceAreaSchema.index({ isActive: 1, order: 1 });

export type PracticeArea = InferSchemaType<typeof practiceAreaSchema>;

export const PracticeAreaModel = model('PracticeArea', practiceAreaSchema, 'practiceAreas');
