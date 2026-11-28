import { INTAKE_ERRORS } from '@casebridge/shared';
import { AppError } from '../../middleware/errors.js';

const conflict = (code: string, message: string) => new AppError(409, code, message);

export const errors = {
  notFound: () => new AppError(404, 'NOT_FOUND', 'Intake not found.'),
  alreadyOpened: () =>
    conflict(INTAKE_ERRORS.alreadyOpened, 'A case has already been opened from this intake.'),
  checkRequired: () => conflict(INTAKE_ERRORS.checkRequired, 'Run the conflict check first.'),
  checkChanged: () =>
    conflict(INTAKE_ERRORS.checkChanged, 'The intake changed. Look at the current check.'),
  notCleared: () =>
    conflict(INTAKE_ERRORS.notCleared, 'A Lawyer has not marked this intake "No conflict".'),
  newHits: () =>
    conflict(
      INTAKE_ERRORS.newHits,
      'New possible conflicts appeared since the decision. A Lawyer must decide again.',
    ),
  emailRequired: () =>
    conflict(INTAKE_ERRORS.emailRequired, 'Add the client’s email for the portal invite.'),
  emailOfTeam: () =>
    conflict(INTAKE_ERRORS.emailOfTeam, 'This email belongs to a member of the firm.'),
  emailOfOtherClient: () =>
    conflict(
      INTAKE_ERRORS.emailOfOtherClient,
      'This email belongs to an account with a different name.',
    ),
  accountDeactivated: () =>
    conflict(INTAKE_ERRORS.accountDeactivated, 'The account with this email is deactivated.'),
};
