import { model, Schema, type InferSchemaType } from 'mongoose';

/** One question and answer the chatbot may use. Hidden instead of deleted. */
const faqSchema = new Schema(
  {
    question: { type: String, required: true },
    answer: { type: String, required: true },
    order: { type: Number, default: 0, required: true },
    isActive: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

faqSchema.index({ isActive: 1, order: 1, createdAt: 1 });

export type Faq = InferSchemaType<typeof faqSchema>;

export const FaqModel = model('Faq', faqSchema);
