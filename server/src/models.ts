// Registers every Mongoose model, so tools that sync indexes see them all.
export { ArticleModel } from './modules/articles/model.js';
export { AuditLogModel } from './modules/audit/model.js';
export { LinkTokenModel } from './modules/auth/link.model.js';
export { SessionModel } from './modules/auth/session.model.js';
export { EnquiryModel } from './modules/enquiries/model.js';
export { LawyerProfileModel } from './modules/lawyers/model.js';
export { EmailTemplateModel, NotificationModel } from './modules/notify/model.js';
export { PracticeAreaModel } from './modules/practice-areas/model.js';
export { UserModel } from './modules/users/model.js';
