import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Phase } from '../domain/types';
import type { Unit } from '../domain/units';
import { repo, useExercises, useSettings, useTemplates } from '../store';
import { Card, NumInput, Segmented } from '../ui/kit';

const STEPS = ['welcome', 'units', 'you', 'lifts', 'cycling', 'done'] as const;
type Step = (typeof STEPS)[number];

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function Onboarding() {
  const s = useSettings();
  const templates = useTemplates();
  const exercises = useExercises();

  const [step, setStep] = useState<Step>('welcome');
  const [dir, setDir] = useState<'push' | 'pop'>('push');
  const [unit, setUnit] = useState<Unit>('kg');
  const [bodyweight, setBodyweight] = useState<number | undefined>();
  const [phase, setPhase] = useState<Phase>('maintain');
  const [baselines, setBaselines] = useState<Record<string, number | undefined>>({});
  const [z2Hours, setZ2Hours] = useState<number | undefined>();
  const [keyRides, setKeyRides] = useState<number | undefined>();
  const [saving, setSaving] = useState(false);

  // "Run setup again" starts from the current choices, so clicking through changes nothing.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!s || loaded) return;
    setLoaded(true);
    setUnit(s.defaultUnit ?? 'kg');
    setPhase(s.phase);
  }, [s, loaded]);

  if (!s || !templates || !exercises) return null;

  // Main lifts = first two exercises of each queued session, in queue order.
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const mainLifts = [
    ...new Set(
      s.queue.order.flatMap((id) => templates.find((t) => t.id === id)?.items.slice(0, 2).map((i) => i.exerciseId) ?? []),
    ),
  ]
    .map((id) => byId.get(id))
    .filter((e) => e !== undefined);

  const idx = STEPS.indexOf(step);
  const next = () => {
    setDir('push');
    setStep(STEPS[Math.min(STEPS.length - 1, idx + 1)]!);
    window.scrollTo(0, 0);
  };
  const back = () => {
    setDir('pop');
    setStep(STEPS[Math.max(0, idx - 1)]!);
    window.scrollTo(0, 0);
  };

  const finish = async () => {
    setSaving(true);
    await repo.completeOnboarding({
      unit,
      ...(bodyweight !== undefined ? { bodyweight } : {}),
      phase,
      baselines,
      z2MinutesPerWeek: Math.round((z2Hours ?? s.z2MinutesPerWeek / 60) * 60),
      keyRidesPerWeek: Math.round(keyRides ?? s.keyRidesPerWeek),
    });
    window.location.hash = '#/';
  };

  const skip = () => repo.updateSettings({ onboarded: true });

  return (
    <div className="onb">
      {step !== 'welcome' && (
        <div className="onb-top">
          {step !== 'done' ? (
            <button className="icon-btn plain" type="button" aria-label="Back" onClick={back}><ChevronLeft /></button>
          ) : <span style={{ width: 44 }} />}
          <div className="onb-dots" aria-label={`Step ${idx} of ${STEPS.length - 2}`}>
            {STEPS.slice(1, -1).map((st, i) => <i key={st} className={i + 1 <= idx ? 'on' : ''} />)}
          </div>
          {step !== 'done' ? (
            <button className="btn ghost sm" type="button" onClick={skip}>Skip</button>
          ) : <span style={{ width: 44 }} />}
        </div>
      )}

      <div key={step} className={`onb-body route-${dir}`}>
        {step === 'welcome' && (
          <div className="onb-welcome">
            <div className="onb-mark" aria-hidden="true"><i /><i /><i /><i /><i /></div>
            <h1 className="onb-wordmark">wrk</h1>
            <p className="onb-lede">Lifting, riding and eating in one place. A queue instead of a calendar, so a missed day never breaks the plan.</p>
          </div>
        )}

        {step === 'units' && (
          <>
            <h1 className="onb-title">Kilos or pounds?</h1>
            <p className="onb-sub">Used for every lift. You can still switch single exercises later.</p>
            <div className="onb-choice">
              {(['kg', 'lb'] as const).map((u) => (
                <button key={u} type="button" className="card onb-pick" aria-pressed={unit === u} onClick={() => setUnit(u)}>
                  <span className="onb-pick-big">{u}</span>
                  <span className="small muted">{u === 'kg' ? 'Kilograms · 2.5 kg steps' : 'Pounds · 5 lb steps'}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 'you' && (
          <>
            <h1 className="onb-title">About you</h1>
            <p className="onb-sub">Your weight starts the trend line and calorie targets today, not in two weeks.</p>
            <Card>
              <div className="s-like-row">
                <span>Weight</span>
                <div className="row" style={{ gap: 8, width: 140 }}>
                  <NumInput decimal center label={`Body weight in ${unit}`} value={bodyweight} onCommit={setBodyweight} placeholder="–" />
                  <span className="muted">{unit}</span>
                </div>
              </div>
            </Card>
            <div className="eyebrow" style={{ marginTop: 6 }}>Phase</div>
            <Segmented<Phase>
              label="Phase"
              value={phase}
              onChange={setPhase}
              options={[{ value: 'cut', label: 'Cut' }, { value: 'maintain', label: 'Maintain' }, { value: 'bulk', label: 'Bulk' }]}
            />
            <p className="small muted">
              {phase === 'cut' && 'About 400 kcal under maintenance. Lifts hold their load: keeping your numbers counts as a win.'}
              {phase === 'maintain' && 'Eat at maintenance. Lifts progress normally.'}
              {phase === 'bulk' && 'About 250 kcal over maintenance. Lifts progress normally.'}
            </p>
          </>
        )}

        {step === 'lifts' && (
          <>
            <h1 className="onb-title">Starting weights</h1>
            <p className="onb-sub">Your current working weight for each main lift. Your first workout starts here. Leave a lift blank if you're not sure.</p>
            <Card flush>
              {mainLifts.map((e) => (
                <div key={e.id} className="s-like-row">
                  <span className="grow">
                    {e.name}
                    {e.kind === 'bodyweight-loaded' && <span className="tiny muted" style={{ display: 'block' }}>Added weight</span>}
                  </span>
                  <div className="row" style={{ gap: 8, width: 132 }}>
                    <NumInput
                      decimal
                      center
                      label={`${e.name} starting weight in ${unit}`}
                      value={e.id in baselines ? baselines[e.id] : (e.unit ?? 'kg') === unit ? e.baseline : undefined}
                      onCommit={(v) => setBaselines((b) => ({ ...b, [e.id]: v }))}
                      placeholder="–"
                    />
                    <span className="muted small" style={{ width: 18 }}>{unit}</span>
                  </div>
                </div>
              ))}
            </Card>
          </>
        )}

        {step === 'cycling' && (
          <>
            <h1 className="onb-title">Riding</h1>
            <p className="onb-sub">Weekly targets, not fixed days. Today's ride suggestion works around your Legs session.</p>
            <Card flush>
              <div className="s-like-row">
                <span className="grow">Zone 2 per week</span>
                <div className="row" style={{ gap: 8, width: 120 }}>
                  <NumInput decimal center label="Zone 2 hours per week" value={z2Hours ?? s.z2MinutesPerWeek / 60} onCommit={setZ2Hours} />
                  <span className="muted small">h</span>
                </div>
              </div>
              <div className="s-like-row">
                <span className="grow">Key rides per week</span>
                <div className="row" style={{ gap: 8, width: 120 }}>
                  <NumInput center label="Key rides per week" value={keyRides ?? s.keyRidesPerWeek} onCommit={setKeyRides} />
                  <span className="muted small" style={{ visibility: 'hidden' }}>h</span>
                </div>
              </div>
            </Card>
            <p className="small muted">Key rides alternate tempo (3×12 min) and VO2 (5×4 min), and wait 48 h after Legs.</p>
          </>
        )}

        {step === 'done' && (
          <>
            <h1 className="onb-title">You're set</h1>
            <p className="onb-sub">Two things worth knowing:</p>
            <Card flush>
              {!isStandalone() && (
                <div className="s-like-row" style={{ alignItems: 'flex-start' }}>
                  <span className="onb-num">1</span>
                  <span className="grow small">
                    <b>Add to Home Screen.</b> In Safari: Share, then Add to Home Screen. Always open it from the icon, because data in a Safari tab is kept separately.
                  </span>
                </div>
              )}
              <div className="s-like-row" style={{ alignItems: 'flex-start' }}>
                <span className="onb-num">{isStandalone() ? 1 : 2}</span>
                <span className="grow small">
                  <b>Everything stays on this phone.</b> Export a backup now and then: Settings, then Backup & data.
                </span>
              </div>
            </Card>
          </>
        )}
      </div>

      <div className="onb-actions">
        {step === 'welcome' && (
          <>
            <button className="btn primary block" type="button" onClick={next}>Set up · 1 min</button>
            <button className="btn ghost block" type="button" onClick={skip}>Skip for now</button>
          </>
        )}
        {step !== 'welcome' && step !== 'done' && (
          <button className="btn primary block" type="button" onClick={next}>Continue</button>
        )}
        {step === 'done' && (
          <button className="btn primary block" type="button" disabled={saving} onClick={finish}>{saving ? 'Saving…' : "Let's go"}</button>
        )}
      </div>
    </div>
  );
}
