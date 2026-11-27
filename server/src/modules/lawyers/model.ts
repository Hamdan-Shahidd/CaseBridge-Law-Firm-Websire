import { model, Schema, type InferSchemaType } from 'mongoose';

/** The public directory entry for a user with the lawyer role. The name comes from the user. */
const lawyerProfileSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    slug: { type: String, required: true, unique: true },
    bio: { type: String, default: '' },
    practiceAreaIds: [{ type: Schema.Types.ObjectId, ref: 'PracticeArea' }],
    city: { type: String, required: true },
    /** Lower-cased city, so the directory filter matches whatever the capitals. */
    cityKey: { type: String, required: true },
    courts: { type: [String], default: [] },
    education: { type: [String], default: [] },
    languages: { type: [String], default: [] },
    photoUrl: { type: String, default: null },
    isPublished: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

lawyerProfileSchema.index({ isPublished: 1, cityKey: 1 });
lawyerProfileSchema.index({ isPublished: 1, practiceAreaIds: 1 });

export type LawyerProfile = InferSchemaType<typeof lawyerProfileSchema>;

export const LawyerProfileModel = model('LawyerProfile', lawyerProfileSchema, 'lawyerProfiles');
