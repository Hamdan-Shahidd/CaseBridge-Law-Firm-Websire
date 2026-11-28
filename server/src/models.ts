// Registers every Mongoose model, so tools that sync indexes see them all.
export { ArticleModel } from './modules/articles/model.js';
export { AuditLogModel } from './modules/audit/model.js';
export { CaseModel, CounterModel } from './modules/cases/model.js';
export { ClientModel } from './modules/clients/model.js';
export { IntakeModel } from './modules/intakes/model.js';
export { LinkTokenModel } from './modules/auth/link.model.js';
export { SessionModel } from './modules/auth/session.model.js';
export { AvailabilityModel } from './modules/availability/model.js';
export { ConsultationModel } from './modules/bookings/model.js';
export { EnquiryModel } from './modules/enquiries/model.js';
export { LawyerProfileModel } from './modules/lawyers/model.js';
export { EmailTemplateModel, NotificationModel } from './modules/notify/model.js';
export { PracticeAreaModel } from './modules/practice-areas/model.js';
export { UserModel } from './modules/users/model.js';
