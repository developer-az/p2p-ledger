import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/web/api.js';
import { decideHabit } from '../src/web/app/add/add-logic.js';
import { HoldCard } from '../src/web/app/add/HoldCard.js';

const result = (over: Partial<{ needsConfirmation: boolean; message: string; goalDelayDays: number | null; goalTitle: string | null }> = {}) => ({
  needsConfirmation: false,
  message: '',
  goalDelayDays: null,
  goalTitle: null,
  ...over,
});

describe('habit hold ("Check this spend")', () => {
  it('holds the spend with the check\'s own sentence when it needs confirmation', async () => {
    const check = vi.fn().mockResolvedValue(result({ needsConfirmation: true, message: 'This is your third dining spend today.' }));
    await expect(decideHabit(check)).resolves.toEqual({ kind: 'hold', message: 'This is your third dining spend today.' });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('falls back to the goal-delay sentence, then to a generic one', async () => {
    await expect(decideHabit(async () => result({ needsConfirmation: true, goalDelayDays: 3, goalTitle: 'Trip' })))
      .resolves.toEqual({ kind: 'hold', message: 'This pushes Trip back by 3 days.' });
    await expect(decideHabit(async () => result({ needsConfirmation: true })))
      .resolves.toEqual({ kind: 'hold', message: 'This spend needs a confirmation before it is logged.' });
  });

  it('logs straight away when no confirmation is needed', async () => {
    await expect(decideHabit(async () => result({ message: 'fine' }))).resolves.toEqual({ kind: 'log' });
  });

  it('logs when the check route is missing (404) but rethrows any other failure', async () => {
    await expect(decideHabit(async () => { throw new ApiError('not found', 404); })).resolves.toEqual({ kind: 'log' });
    await expect(decideHabit(async () => { throw new ApiError('boom', 500); })).rejects.toThrow('boom');
    await expect(decideHabit(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });

  it('renders the hold card with the message and both choices', () => {
    const html = renderToStaticMarkup(createElement(HoldCard, { message: 'Pause. This is a lot for dining.', onCancel: () => undefined, onConfirm: () => undefined }));
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-labelledby="habit-confirm-title"');
    expect(html).toContain('Check this spend');
    expect(html).toContain('Pause. This is a lot for dining.');
    expect(html).toContain('>Not now<');
    expect(html).toContain('>Log this spend<');
  });
});
