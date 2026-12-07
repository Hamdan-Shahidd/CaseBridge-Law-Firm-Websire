/**
 * The short phrases that are slotted into emails and calendar entries, in both languages. Whole
 * emails are templates (templates.ts); these are the pieces chosen from the data.
 */
import type { Language } from '@casebridge/shared';

const en = {
  inPerson: 'In person at the office',
  online: 'Online',
  onlineJoin: (url: string) => `Online. Join at ${url}`,
  onlineLater: 'Online. The office will send you a video link before the meeting.',
  consultationWith: (name: string) => `Consultation with ${name}`,
  movedByVisitor: (name: string) => `${name} moved their consultation to a new time.`,
  cancelledByOffice: (name: string) => `The office cancelled the consultation with ${name}.`,
  cancelledByVisitor: (name: string) => `${name} cancelled their consultation.`,
  officeCancelledYours: (lawyer: string) =>
    `The office has cancelled your consultation with ${lawyer}. Please contact the office to arrange another time.`,
  youCancelled: (lawyer: string) => `You cancelled your consultation with ${lawyer}.`,
  hearingTitle: (caseNumber: string) => `Hearing: case ${caseNumber}`,
  courtToBeConfirmed: 'Court to be confirmed',
  toBeConfirmed: 'To be confirmed',
  noneRecorded: 'None recorded',
  sendBy: (day: string) => `Please send them by ${day}.\n`,
  priority: { low: 'Low', normal: 'Normal', high: 'High' },
  invoiceRef: (number: string) => `invoice ${number}`.trim(),
  consultationOn: (when: string) => `consultation on ${when}`,
  aConsultation: 'a consultation',
  yourRef: (what: string) => `your ${what}`,
  listSeparator: ', ',
};

const ur: typeof en = {
  inPerson: 'دفتر میں حاضر ہو کر',
  online: 'آن لائن',
  onlineJoin: (url) => `آن لائن۔ اس لنک سے شامل ہوں: ${url}`,
  onlineLater: 'آن لائن۔ ملاقات سے پہلے دفتر آپ کو ویڈیو لنک بھیجے گا۔',
  consultationWith: (name) => `${name} سے مشاورت`,
  movedByVisitor: (name) => `${name} نے اپنی مشاورت کا وقت بدل دیا ہے۔`,
  cancelledByOffice: (name) => `دفتر نے ${name} کی مشاورت منسوخ کر دی ہے۔`,
  cancelledByVisitor: (name) => `${name} نے اپنی مشاورت منسوخ کر دی ہے۔`,
  officeCancelledYours: (lawyer) =>
    `دفتر نے ${lawyer} کے ساتھ آپ کی مشاورت منسوخ کر دی ہے۔ دوسرا وقت طے کرنے کے لیے دفتر سے رابطہ کریں۔`,
  youCancelled: (lawyer) => `آپ نے ${lawyer} کے ساتھ اپنی مشاورت منسوخ کر دی ہے۔`,
  hearingTitle: (caseNumber) => `پیشی: مقدمہ ${caseNumber}`,
  courtToBeConfirmed: 'عدالت کی تصدیق باقی ہے',
  toBeConfirmed: 'تصدیق باقی ہے',
  noneRecorded: 'کوئی درج نہیں',
  sendBy: (day) => `براہِ کرم ${day} تک بھیج دیں۔\n`,
  priority: { low: 'کم', normal: 'معمول', high: 'زیادہ' },
  invoiceRef: (number) => `انوائس ${number}`.trim(),
  consultationOn: (when) => `${when} کی مشاورت`,
  aConsultation: 'ایک مشاورت',
  yourRef: (what) => `آپ کی ${what}`,
  listSeparator: '، ',
};

export const emailWords = (language: Language) => (language === 'ur' ? ur : en);
