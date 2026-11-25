import 'i18next';
import type { resources } from './index';

// Makes a missing or misspelled translation key a type error.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: (typeof resources)['en'];
  }
}
