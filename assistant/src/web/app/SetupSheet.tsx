import { useEffect, useMemo, useRef, useState } from 'react';
import { m, useReducedMotion } from 'motion/react';
import {
  api,
  isApiError,
  type AccountRef,
  type FinancialContextPatch,
  type GoalCategory,
  type HabitStrictness,
  type MoneyProfile,
  type PayCadence,
} from '../api.js';
import { money } from './format.js';
import { suggestedWeeklyBudget } from './money-plan.js';
import { enter } from './motion-presets.js';
import { Sheet, useToast } from './ui.js';

type Step = 0 | 1 | 2 | 3 | 4 | 5;

const PAY_OPTIONS: { value: PayCadence; label: string }[] = [
  { value: 'weekly', label: 'Every week' },
  { value: 'biweekly', label: 'Every two weeks' },
  { value: 'semimonthly', label: 'Twice a month' },
  { value: 'monthly', label: 'Every month' },
  { value: 'irregular', label: 'It varies' },
];

const GOAL_OPTIONS: { value: GoalCategory; label: string }[] = [
  { value: 'emergency', label: 'Emergency fund' },
  { value: 'travel', label: 'Travel' },
  { value: 'purchase', label: 'A purchase' },
  { value: 'debt_freedom', label: 'Debt payoff' },
  { value: 'investing', label: 'Investing' },
  { value: 'custom', label: 'Something else' },
];

const HABIT_OPTIONS: { value: HabitStrictness; label: string; hint: string }[] = [
  { value: 'gentle', label: 'Gentle', hint: 'Log spends without a pause.' },
  { value: 'balanced', label: 'Balanced', hint: 'Keep the usual pace. No extra stop.' },
  { value: 'strict', label: 'Strict', hint: 'Pause when a spend would push a goal back.' },
];

function parseMinor(text: string): number | null {
  const cleaned = text.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > 999_000) return null;
  return Math.round(value * 100);
}

function textFromMinor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return '';
  return (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2);
}

export function SetupSheet({
  open,
  onClose,
  me,
  profile,
  mode = 'onboarding',
  initialStep = 0,
  suggestedCashMinor,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  me: AccountRef;
  profile?: MoneyProfile;
  mode?: 'onboarding' | 'edit';
  initialStep?: 0 | 1 | 2;
  suggestedCashMinor?: number | null;
  onSaved: (step: 0 | 1 | 2) => Promise<void> | void;
}) {
  const toast = useToast();
  const reduce = useReducedMotion();
  const contextDirty = useRef(false);
  const [step, setStep] = useState<Step>(0);
  const [cashText, setCashText] = useState('');
  const [creditText, setCreditText] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [affectsWallet, setAffectsWallet] = useState(true);
  const [cadence, setCadence] = useState<PayCadence>('monthly');
  const [payday, setPayday] = useState('');
  const [billsText, setBillsText] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTargetText, setGoalTargetText] = useState('');
  const [goalMonthlyText, setGoalMonthlyText] = useState('');
  const [goalCategory, setGoalCategory] = useState<GoalCategory>('emergency');
  const [habit, setHabit] = useState<HabitStrictness>('balanced');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    contextDirty.current = false;
    setStep(initialStep);
    setCashText(textFromMinor(profile?.walletCashMinor ?? (suggestedCashMinor || null)));
    setCreditText(textFromMinor(profile?.creditOwedMinor ?? 0));
    setBudgetText(textFromMinor(profile?.weeklyBudgetMinor));
    setAffectsWallet(profile?.spendLogsAffectWallet ?? true);
    setCadence('monthly');
    setPayday('');
    setBillsText('');
    setGoalTitle('');
    setGoalTargetText('');
    setGoalMonthlyText('');
    setGoalCategory('emergency');
    setHabit('balanced');
    setBusy(false);
    setError(null);
    api.context(me.id).then((ctx) => {
      if (!live || contextDirty.current) return;
      setCadence(ctx.payCadence);
      setPayday(ctx.nextPayday ?? '');
      setBillsText(ctx.monthlyFixedBillsMinor > 0 ? textFromMinor(ctx.monthlyFixedBillsMinor) : '');
      setHabit(ctx.habitStrictness);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [open, profile, mode, initialStep, suggestedCashMinor, me.id]);

  const cashMinor = parseMinor(cashText);
  const creditParsed = parseMinor(creditText);
  const creditMinor = creditParsed ?? 0;
  const budgetMinor = parseMinor(budgetText);
  const balanceForPace = cashMinor ?? profile?.walletCashMinor ?? (suggestedCashMinor || null);
  const suggestion = useMemo(
    () => suggestedWeeklyBudget(balanceForPace, 0),
    [balanceForPace],
  );
  const suggestions = useMemo(() => {
    if (balanceForPace === null || balanceForPace <= 0) {
      return [...new Set([5_000, suggestion, 10_000, 15_000])].sort((a, b) => a - b);
    }
    const pct = (share: number) => Math.max(5_000, Math.round((balanceForPace * share) / 1000) * 1000);
    const base = suggestion;
    return [...new Set([pct(0.1), pct(0.18), base, pct(0.25)])].sort((a, b) => a - b);
  }, [balanceForPace, suggestion]);

  const canContinue = step === 0
    ? cashMinor !== null
    : step === 1
      ? creditText.trim() === '' || creditParsed !== null
      : step === 2
        ? budgetMinor !== null && budgetMinor > 0
        : true;

  async function persist(scope: { bills: boolean; goal: boolean; habit: boolean }) {
    if (cashMinor === null || budgetMinor === null || budgetMinor <= 0) return;
    setBusy(true);
    setError(null);
    let financeSaved = false;
    try {
      await api.updateFinance(me.id, {
        walletCashMinor: cashMinor,
        rebaseCash: cashMinor !== profile?.walletCashMinor,
        creditOwedMinor: creditMinor,
        weeklyBudgetMinor: budgetMinor,
        spendLogsAffectWallet: affectsWallet,
      });
      financeSaved = true;
      if (scope.bills || scope.habit) {
        const patch: FinancialContextPatch = {};
        if (scope.bills) {
          if (billsText.trim() !== '') {
            const bills = parseMinor(billsText);
            if (bills === null) throw new Error('Enter monthly bills as a dollar amount.');
            patch.monthlyFixedBillsMinor = bills;
          }
          if (payday.trim() !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(payday.trim())) {
            throw new Error('Payday needs a real date.');
          }
          patch.payCadence = cadence;
          patch.nextPayday = payday.trim() === '' ? null : payday.trim();
        }
        if (scope.habit) patch.habitStrictness = habit;
        await api.updateContext(me.id, patch);
      }
      if (scope.goal) {
        const title = goalTitle.trim();
        const target = goalTargetText.trim() === '' ? null : parseMinor(goalTargetText);
        const monthly = goalMonthlyText.trim() === '' ? 0 : parseMinor(goalMonthlyText);
        const started = title.length > 0 || goalTargetText.trim() !== '' || goalMonthlyText.trim() !== '';
        if (started) {
          if (!title) throw new Error('Name the goal, or clear the amount to skip it.');
          if (target === null || target <= 0) throw new Error('Add a target amount for the goal, or clear the name to skip it.');
          if (monthly === null) throw new Error('Enter the monthly amount as dollars, or leave it blank.');
          await api.createGoal(me.id, {
            title,
            category: goalCategory,
            targetMinor: target,
            monthlyContributionMinor: monthly,
          });
        }
      }
      const savedStep = (step > 2 ? 2 : step) as 0 | 1 | 2;
      await onSaved(savedStep);
      toast(mode === 'onboarding' ? 'Baseline saved.' : 'Your snapshot is updated.', { tone: 'good' });
      onClose();
    } catch (e) {
      if (financeSaved && isApiError(e) && e.status === 404) {
        setError('Cash and the weekly plan are saved. Bills, the goal, or habit mode is not available on this server yet.');
      } else {
        setError((e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  }

  const total = 6;

  return (
    <Sheet
      open={open}
      title={mode === 'onboarding' ? 'Set your starting point' : 'Edit your snapshot'}
      subtitle={mode === 'onboarding' ? 'Cash and a weekly pace are enough to save a baseline. Bills, payday, goals, and habit mode are optional.' : 'Change one number, or add bills and a goal.'}
      onClose={onClose}
    >
      <div className="setup">
        <div className="setup-steps" aria-label={`Step ${step + 1} of ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={`setup-step${i <= step ? ' is-on' : ''}`} />
          ))}
          <span className="setup-step-label">Step {step + 1} of {total}</span>
        </div>

        <m.div key={step} {...enter(reduce)}>
          {step === 0 ? (
            <div className="setup-panel">
              <h3>What&apos;s in your spending account right now?</h3>
              <p className="muted">Checking, debit, cash in your pocket — the money you can actually spend today.</p>
              <label className="setup-amount">
                <span>$</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  placeholder="0"
                  value={cashText}
                  onChange={(e) => setCashText(e.target.value)}
                  aria-label="Cash balance"
                />
              </label>
              <div className="chips setup-chips">
                {[250, 500, 1_000, 2_500].map((value) => (
                  <button key={value} type="button" className="chip" aria-pressed={cashMinor === value * 100} onClick={() => setCashText(String(value))}>
                    ${value.toLocaleString('en-US')}
                  </button>
                ))}
              </div>
              <p className="hint">You can update this any time. It stays on this account.</p>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="setup-panel">
              <h3>Amount you owe, if you want it counted</h3>
              <p className="muted">Optional. Type a total you want subtracted from net position—not a linked card.</p>
              <label className="setup-amount">
                <span>$</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  placeholder="0"
                  value={creditText}
                  onChange={(e) => setCreditText(e.target.value)}
                  aria-label="Credit owed"
                />
              </label>
              <div className="chips setup-chips">
                <button type="button" className="chip" aria-pressed={creditMinor === 0} onClick={() => setCreditText('0')}>
                  Nothing right now
                </button>
                {[500, 1_000, 2_500].map((value) => (
                  <button key={value} type="button" className="chip" aria-pressed={creditMinor === value * 100} onClick={() => setCreditText(String(value))}>
                    ${value.toLocaleString('en-US')}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="setup-panel">
              <h3>What feels comfortable to spend in a week?</h3>
              <p className="muted">
                Your weekly spending pace, not your net. Net is cash plus income minus logged spend minus card
                balance, so each spend you log lowers it.
              </p>
              <label className="setup-amount">
                <span>$</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  placeholder="0"
                  value={budgetText}
                  onChange={(e) => setBudgetText(e.target.value)}
                  aria-label="Weekly plan"
                />
              </label>
              <div className="chips setup-chips">
                {suggestions.map((value) => (
                  <button key={value} type="button" className="chip" aria-pressed={budgetMinor === value} onClick={() => setBudgetText(textFromMinor(value))}>
                    {money(value)}/wk
                  </button>
                ))}
              </div>
              {mode === 'edit' ? (
                <div className="setup-toggle-block">
                  <label className="setup-toggle">
                    <input type="checkbox" checked={affectsWallet} onChange={(e) => setAffectsWallet(e.target.checked)} />
                    <span>Subtract new spends from projected cash</span>
                  </label>
                  <p className="hint setup-toggle-hint">
                    {affectsWallet
                      ? 'Each spend you log lowers the net figure on Overview until you edit cash again.'
                      : 'Spends stay as history only, and your cash baseline stays where you set it.'}
                  </p>
                </div>
              ) : null}
              <p className="hint">Pace chips scale from your cash balance ({balanceForPace === null ? 'set cash first' : money(balanceForPace)}). You can change the plan at any time.</p>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="setup-panel">
              <h3>Bills and the next payday</h3>
              <p className="muted">Used to spread what is left across the days until you are paid. Skip this if you do not know yet.</p>
              <label className="setup-field" htmlFor="setup-bills">Monthly bills</label>
              <div className="setup-amount">
                <span aria-hidden="true">$</span>
                <input
                  id="setup-bills"
                  inputMode="decimal"
                  placeholder="0"
                  value={billsText}
                  onChange={(e) => { contextDirty.current = true; setBillsText(e.target.value); }}
                />
              </div>
              <label className="setup-field" htmlFor="setup-payday">Next payday</label>
              <input
                id="setup-payday"
                type="date"
                value={payday}
                onChange={(e) => { contextDirty.current = true; setPayday(e.target.value); }}
              />
              <label className="setup-field" htmlFor="setup-cadence">How often you are paid</label>
              <select
                id="setup-cadence"
                value={cadence}
                onChange={(e) => { contextDirty.current = true; setCadence(e.target.value as PayCadence); }}
              >
                {PAY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="setup-panel">
              <h3>A first savings goal</h3>
              <p className="muted">Optional. Leave it blank and nothing is created.</p>
              <label className="setup-field" htmlFor="setup-goal-name">Goal name</label>
              <input
                id="setup-goal-name"
                value={goalTitle}
                maxLength={100}
                placeholder="Emergency fund"
                onChange={(e) => setGoalTitle(e.target.value)}
              />
              <label className="setup-field" htmlFor="setup-goal-target">Target</label>
              <div className="setup-amount">
                <span aria-hidden="true">$</span>
                <input
                  id="setup-goal-target"
                  inputMode="decimal"
                  placeholder="0"
                  value={goalTargetText}
                  onChange={(e) => setGoalTargetText(e.target.value)}
                />
              </div>
              <label className="setup-field" htmlFor="setup-goal-month">Monthly amount</label>
              <div className="setup-amount">
                <span aria-hidden="true">$</span>
                <input
                  id="setup-goal-month"
                  inputMode="decimal"
                  placeholder="0"
                  value={goalMonthlyText}
                  onChange={(e) => setGoalMonthlyText(e.target.value)}
                />
              </div>
              <label className="setup-field" htmlFor="setup-goal-kind">What it is for</label>
              <select id="setup-goal-kind" value={goalCategory} onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}>
                {GOAL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          ) : null}

          {step === 5 ? (
            <div className="setup-panel">
              <h3>How should a spend be checked?</h3>
              <fieldset className="set-fieldset">
                <legend className="set-legend">Habit mode</legend>
                <div className="set-choices">
                  {HABIT_OPTIONS.map((option) => (
                    <label key={option.value} className="set-choice setup-choice">
                      <input
                        type="radio"
                        name="habit-mode"
                        value={option.value}
                        checked={habit === option.value}
                        onChange={() => { contextDirty.current = true; setHabit(option.value); }}
                      />
                      <span>
                        <strong>{option.label}</strong>
                        <span className="hint">{option.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          ) : null}
        </m.div>

        {error ? <p className="error-text" role="alert">{error}</p> : null}

        <div className="setup-actions">
          {step > 0 ? (
            <button type="button" className="btn" onClick={() => setStep((step - 1) as Step)} disabled={busy}>
              Back
            </button>
          ) : (
            <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>
              {mode === 'edit' ? 'Cancel' : 'Skip for now'}
            </button>
          )}
          <div className="setup-actions-main">
            {step === 1 ? (
              <button
                type="button"
                className="btn"
                onClick={() => { setCreditText(''); setStep(2); }}
                disabled={busy}
              >
                Skip
              </button>
            ) : null}
            {step < 2 ? (
              <button type="button" className="btn btn-primary btn-44" onClick={() => setStep((step + 1) as Step)} disabled={!canContinue}>
                Continue
              </button>
            ) : null}
            {step === 2 ? (
              <>
                <button type="button" className="btn" onClick={() => void persist({ bills: false, goal: false, habit: false })} disabled={!canContinue || busy}>
                  {busy ? 'Saving…' : 'Save baseline'}
                </button>
                <button type="button" className="btn btn-primary btn-44" onClick={() => setStep(3)} disabled={!canContinue || busy}>
                  Continue
                </button>
              </>
            ) : null}
            {step === 3 ? (
              <>
                <button type="button" className="btn" onClick={() => void persist({ bills: false, goal: false, habit: false })} disabled={!canContinue || busy}>
                  Skip the rest
                </button>
                <button type="button" className="btn btn-primary btn-44" onClick={() => setStep(4)} disabled={busy}>
                  Continue
                </button>
              </>
            ) : null}
            {step === 4 ? (
              <>
                <button type="button" className="btn" onClick={() => void persist({ bills: true, goal: false, habit: false })} disabled={busy}>
                  Skip the rest
                </button>
                <button type="button" className="btn btn-primary btn-44" onClick={() => setStep(5)} disabled={busy}>
                  Continue
                </button>
              </>
            ) : null}
            {step === 5 ? (
              <>
                <button type="button" className="btn" onClick={() => void persist({ bills: true, goal: true, habit: false })} disabled={busy}>
                  Skip
                </button>
                <button type="button" className="btn btn-primary btn-44" onClick={() => void persist({ bills: true, goal: true, habit: true })} disabled={busy}>
                  {busy ? 'Saving…' : 'Finish'}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
