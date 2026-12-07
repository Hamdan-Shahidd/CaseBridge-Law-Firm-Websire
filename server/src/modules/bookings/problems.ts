/** The refusals shared by the ways of making a booking. */
import { BOOKING_ERRORS } from '@casebridge/shared';
import { AppError } from '../../middleware/errors.js';

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Booking not found.');
export const slotTaken = () =>
  new AppError(409, BOOKING_ERRORS.slotTaken, 'That time was just taken. Choose another.');
export const slotUnavailable = () =>
  new AppError(409, BOOKING_ERRORS.slotUnavailable, 'That time is not available.');
export const holdExpired = () =>
  new AppError(409, BOOKING_ERRORS.holdExpired, 'The time is no longer held. Choose it again.');
export const tooLate = () =>
  new AppError(
    409,
    BOOKING_ERRORS.tooLate,
    'It is too late to change this online. Please contact the office.',
  );
