/**
 * Scrubs identifiers out of free text before it is sent to an LLM.
 * Amounts (`$12.50`, `1,250.00`) and merchant words stay. Last-four card
 * fragments and bare digit runs shorter than 13 stay, so a price or an order
 * number is not mistaken for a card. Phone numbers need separators or a
 * leading `+`, so a 10-digit amount is left alone.
 */

export function redactPii(text: string): string {
  if (!text) return text;
  const email = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
  const ssn = /\b\d{3}-\d{2}-\d{4}\b/g;
  const ssnSpaced = /\b\d{3}\s\d{2}\s\d{4}\b/g;
  const cardGrouped = /\b(?:\d{4}[\s-]){3}\d{4}\b/g;
  const cardAmex = /\b\d{4}[\s-]\d{6}[\s-]\d{5}\b/g;
  const phoneIntl = /(?<!\d)\+\d{10,15}\b/g;
  const phone = /(?<!\d)(?:\+\d{1,3}[\s.-])?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g;
  const cardRun = /\b\d{13,19}\b/g;
  return text
    .replace(email, '[email]')
    .replace(ssn, '[ssn]')
    .replace(ssnSpaced, '[ssn]')
    .replace(cardGrouped, '[card]')
    .replace(cardAmex, '[card]')
    .replace(phoneIntl, '[phone]')
    .replace(phone, '[phone]')
    .replace(cardRun, '[card]');
}

export function redactOptionalText(text: string | null | undefined): string | null {
  if (text == null) return null;
  return redactPii(text);
}

/** Walks a tool result and scrubs free-text fields before they reach a model. */
export function redactToolPayload(value: unknown): unknown {
  if (typeof value === 'string') return redactPii(value);
  if (Array.isArray(value)) return value.map((item) => redactToolPayload(item));
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(source)) clean[key] = redactToolPayload(source[key]);
    return clean;
  }
  return value;
}
