/** Phone numbers and WhatsApp chat ids. */

/**
 * The digits WhatsApp wants: country code first, nothing else. A number written the Pakistani way
 * (0300 1234567) gets 92; a number with + or 00 in front is taken as it is. Null if it cannot be one.
 */
export function whatsappDigits(input: string): string | null {
  const trimmed = input.trim();
  let digits = trimmed.replace(/\D/g, '');
  if (!trimmed.startsWith('+')) {
    if (digits.startsWith('00')) digits = digits.slice(2);
    else if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** WAHA's id for a person's chat. WhatsApp may also use `@lid` ids, which carry no number. */
export const chatIdOf = (digits: string) => `${digits}@c.us`;

export const digitsOfChatId = (chatId: string): string | null =>
  chatId.endsWith('@c.us') ? chatId.slice(0, -'@c.us'.length) : null;

/** Only one-to-one chats are kept: no groups, channels or status updates. */
export const isPersonalChat = (chatId: string) =>
  chatId.endsWith('@c.us') || chatId.endsWith('@lid');
