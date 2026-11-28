/** The intake form's values. */
import type { createIntakeSchema, Intake } from '@casebridge/shared';
import type { z } from 'zod';

export type IntakeValues = z.input<typeof createIntakeSchema>;

type Party = Intake['opposingParties'][number];

/** Stored values as the form holds them: other spellings one per line, empty boxes for nothing. */
export function valuesOf(intake: Intake): IntakeValues {
  const party = (p: Party) => ({ name: p.name, aliases: p.aliases.join('\n') });
  return {
    source: intake.source,
    client: {
      ...party(intake.client),
      kind: intake.client.kind,
      email: intake.client.email ?? '',
      phone: intake.client.phone ?? '',
    },
    opposingParties: intake.opposingParties.map(party),
    caseType: intake.caseType,
    facts: intake.facts,
  };
}
