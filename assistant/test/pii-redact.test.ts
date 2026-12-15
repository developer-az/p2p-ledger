import { describe, expect, it } from 'vitest';
import { redactOptionalText, redactPii } from '../src/server/pii-redact.js';

describe('pii redact', () => {
  it('removes cards, ssns, emails, and phones while keeping amounts and merchants', () => {
    const input = 'Paid $18.20 at Trader Joe\'s with 4242 4242 4242 4242. Email ada@example.com or call (415) 555-2671. SSN 123-45-6789.';
    expect(redactPii(input)).toBe(
      'Paid $18.20 at Trader Joe\'s with [card]. Email [email] or call [phone]. SSN [ssn].',
    );
  });

  it('covers spaced, dashed, continuous, and amex card shapes', () => {
    expect(redactPii('card 4242-4242-4242-4242')).toBe('card [card]');
    expect(redactPii('card 4242424242424242')).toBe('card [card]');
    expect(redactPii('amex 3782 822463 10005')).toBe('amex [card]');
    expect(redactPii('amex 378282246310005')).toBe('amex [card]');
    expect(redactPii('4111111111111111 spent $20 at Costco')).toBe('[card] spent $20 at Costco');
  });

  it('covers phone and ssn shapes without eating prices, dates, or a last four', () => {
    expect(redactPii('call +1 415-555-2671')).toBe('call [phone]');
    expect(redactPii('call +14155552671')).toBe('call [phone]');
    expect(redactPii('call 415.555.2671')).toBe('call [phone]');
    expect(redactPii('ssn 123 45 6789')).toBe('ssn [ssn]');
    expect(redactPii('ending in 4242')).toBe('ending in 4242');
    expect(redactPii('met on 2026-12-10')).toBe('met on 2026-12-10');
    expect(redactPii("O'Reilly $1,250.00 for 12 bags")).toBe("O'Reilly $1,250.00 for 12 bags");
    expect(redactPii('order #4821 and 1234567890 cents')).toBe('order #4821 and 1234567890 cents');
    expect(redactPii('Lunch $12.50 at Blue Bottle')).toBe('Lunch $12.50 at Blue Bottle');
  });

  it('redacts a plus-address and leaves an empty note alone', () => {
    expect(redactPii('write a+b@c.co')).toBe('write [email]');
    expect(redactPii('')).toBe('');
    expect(redactOptionalText(null)).toBeNull();
    expect(redactOptionalText('note ada@example.com')).toBe('note [email]');
  });
});
