import type { AdminLawyerProfile, PublicLawyer, PublicLawyerSummary } from '@casebridge/shared';
import type { Types } from 'mongoose';
import type { PracticeArea } from '../practice-areas/model.js';
import type { LawyerProfile } from './model.js';

type Stored = LawyerProfile & { _id: Types.ObjectId };
type StoredArea = PracticeArea & { _id: Types.ObjectId };

/** Only active areas are shown, in the Admin's order. */
function areaRefs(profile: Stored, areas: StoredArea[]) {
  const wanted = new Set(profile.practiceAreaIds.map(String));
  return areas
    .filter((area) => wanted.has(area._id.toString()))
    .map((area) => ({ slug: area.slug, name: { en: area.name!.en, ur: area.name!.ur ?? null } }));
}

// Public shapes list every field, so account details such as email or phone can never leak.
export function toPublicSummary(
  profile: Stored,
  name: string,
  areas: StoredArea[],
): PublicLawyerSummary {
  return {
    slug: profile.slug,
    name,
    city: profile.city,
    practiceAreas: areaRefs(profile, areas),
    languages: [...profile.languages],
  };
}

export function toPublicLawyer(profile: Stored, name: string, areas: StoredArea[]): PublicLawyer {
  return {
    ...toPublicSummary(profile, name, areas),
    bio: profile.bio ?? '',
    courts: [...profile.courts],
    education: [...profile.education],
    photoUrl: profile.photoUrl ?? null,
  };
}

export function toAdminProfile(
  profile: Stored,
  user: { name: string; isActive: boolean } | undefined,
): AdminLawyerProfile {
  return {
    id: profile._id.toString(),
    userId: profile.userId.toString(),
    name: user?.name ?? '',
    slug: profile.slug,
    bio: profile.bio ?? '',
    practiceAreaIds: profile.practiceAreaIds.map(String),
    city: profile.city,
    courts: [...profile.courts],
    education: [...profile.education],
    languages: [...profile.languages],
    isPublished: profile.isPublished,
    userActive: user?.isActive === true,
  };
}
