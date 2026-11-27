import type { AdminPracticeArea, PublicPracticeArea } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { PracticeArea } from './model.js';

type Stored = PracticeArea & { _id: Types.ObjectId };

const nameOf = (area: Stored) => ({ en: area.name!.en, ur: area.name!.ur ?? null });

export function toPublicPracticeArea(area: Stored): PublicPracticeArea {
  return { slug: area.slug, name: nameOf(area), description: area.description };
}

export function toAdminPracticeArea(area: Stored): AdminPracticeArea {
  return {
    ...toPublicPracticeArea(area),
    id: area._id.toString(),
    order: area.order,
    isActive: area.isActive,
  };
}
