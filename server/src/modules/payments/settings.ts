/** What the Admin chose, and what that means for a payer right now. */
import type { PaymentSettings, PaymentTerms } from '@casebridge/shared';
import { PaymentSettingsModel } from './model.js';
import type { Gateway } from './safepay.js';

const DEFAULTS: PaymentSettings = {
  bookingCharge: 'none',
  consultationFee: 0,
  deposit: 0,
  demoMode: false,
};

export async function readPaymentSettings(): Promise<PaymentSettings> {
  const stored = await PaymentSettingsModel.findById('payments').lean();
  if (!stored) return DEFAULTS;
  const { bookingCharge, consultationFee, deposit, demoMode } = stored;
  return { bookingCharge, consultationFee, deposit, demoMode };
}

export async function savePaymentSettings(input: PaymentSettings): Promise<void> {
  await PaymentSettingsModel.updateOne({ _id: 'payments' }, input, { upsert: true });
}

/** How money is taken now. The demo switch wins, so turning it on never charges anyone. */
export function modeOf(settings: PaymentSettings, gateway: Gateway | null) {
  if (settings.demoMode) return 'demo' as const;
  return gateway ? ('safepay' as const) : null;
}

export function amountDue(settings: PaymentSettings): number {
  if (settings.bookingCharge === 'full') return settings.consultationFee;
  return settings.bookingCharge === 'deposit' ? settings.deposit : 0;
}

export function termsFor(settings: PaymentSettings, gateway: Gateway | null): PaymentTerms {
  const mode = modeOf(settings, gateway);
  const due = mode ? amountDue(settings) : 0;
  return {
    online: mode !== null,
    demo: mode === 'demo',
    booking: {
      required: due > 0,
      charge: due > 0 ? settings.bookingCharge : 'none',
      fee: settings.consultationFee,
      amountDue: due,
    },
  };
}
