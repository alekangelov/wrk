import { ChevronRight, Target, TrendingUp, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { exportBackupFile } from '../db/exportFile';
import { isFinished } from '../db/derive';
import type { GoalEval } from '../domain/goals';
import type { WeekReview as Review } from '../domain/review';
import { daysBetween, parseISODate } from '../domain/week';
import { href } from '../router';
import { db } from '../store';
import { Card, CountUp, fmt1, fmtInt } from '../ui/kit';
import '../ui/goals.css';
import type { GoalView, Overview } from './overview';

/* ---------------- formatting ---------------- */

const D_M = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const D_M_Y = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "14 Mar", or "14 Mar 2028" outside the current year. */
export function fmtDay(iso: string, now = new Date()): string {
  const d = parseISODate(iso);
  return (d.getFullYear() === now.getFullYear() ? D_M : D_M_Y).format(d);
}

const val = (v: number) => String(Math.round(v * 10) / 10);
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const signed = (v: number, f: (n: number) => string = fmtInt) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${f(Math.abs(v))}`;

/** One-line status, e.g. "On pace for 14 Mar · ahead". */
export function goalStatus(e: GoalEval, targetDate?: string): { text: string; warn: boolean } {
  switch (e.status) {
    case 'reached':
      return { text: 'Reached', warn: false };
    case 'on-pace': {
      const pace = e.pace === 'ahead' ? ' · ahead' : e.pace === 'on-track' ? ' · on track' : e.pace === 'behind' ? ' · behind' : '';
      return { text: `On pace for ${fmtDay(e.eta!)}${pace}`, warn: e.pace === 'behind' };
    }
    case 'off-track':
      return { text: targetDate ? 'Off track · behind' : 'Off track', warn: true };
    default:
      return { text: e.pace === 'behind' ? 'Past target date · need more data' : 'Need more data', warn: e.pace === 'behind' };
  }
}

/* ---------------- goals ---------------- */

function GoalRow({ g }: { g: GoalView }) {
  const st = goalStatus(g.e, g.targetDate);
  return (
    <div className="g-row">
      <div className="g-top">
        <span className="g-name">{g.name}</span>
        <span className="g-val num">
          {g.e.current !== undefined ? val(g.e.current) : '–'}
          <span className="muted"> → {val(g.target)} {g.unit}</span>
        </span>
      </div>
      <div className="bar g-bar"><i style={{ width: `${Math.round(g.e.progress * 100)}%` }} /></div>
      <div className="g-meta tiny">
        <span className={st.warn ? 'warn-text' : 'muted'}>{st.text}</span>
        <span className="muted num">{Math.round(g.e.progress * 100)}%</span>
      </div>
    </div>
  );
}

/** Today: compact list of goals, or a "Set a goal" prompt. */
export function GoalsCard({ o }: { o: Overview }) {
  if (o.goals.length === 0) {
    return (
      <a className="card g-prompt" href={href('settings/goals')}>
        <span className="g-ic" aria-hidden="true"><Target /></span>
        <span className="grow">
          <span className="h3">Set a goal</span>
          <span className="small muted g-sub">Target weight or a lift e1RM</span>
        </span>
        <ChevronRight className="chev" aria-hidden="true" />
      </a>
    );
  }
  const shown = o.goals.slice(0, 3);
  const more = o.goals.length - shown.length;
  return (
    <a className="card g-card" href={href('settings/goals')} aria-label="Goals, edit">
      <div className="between">
        <span className="eyebrow">Goals</span>
        <ChevronRight className="chev" aria-hidden="true" />
      </div>
      {shown.map((g) => <GoalRow key={g.key} g={g} />)}
      {more > 0 && <div className="tiny muted">+{more} more</div>}
    </a>
  );
}

const CW = 320;

/** Series over the last ~3 months, dashed target line and dashed projection to the target. */
function GoalChart({ g, today }: { g: GoalView; today: string }) {
  const h = 56;
  const pts = g.series.filter((p) => daysBetween(p.date, today) <= 90);
  if (pts.length < 2) return null;
  const t0 = parseISODate(pts[0]!.date).getTime();
  const tLast = parseISODate(pts.at(-1)!.date).getTime();
  const eta = g.e.eta ? parseISODate(g.e.eta).getTime() : undefined;
  // Show the projection only when it lands within roughly the same span ahead.
  const showEta = eta !== undefined && eta - tLast <= Math.max(tLast - t0, 14 * 86_400_000) * 1.5;
  const t1 = showEta ? Math.max(eta!, tLast) : tLast;
  const ys = [...pts.map((p) => p.value), g.target];
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.12;
  y0 -= pad; y1 += pad;
  const px = (t: number) => (t1 === t0 ? CW / 2 : ((t - t0) / (t1 - t0)) * CW);
  const py = (v: number) => h - ((v - y0) / (y1 - y0)) * h;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${px(parseISODate(p.date).getTime()).toFixed(1)} ${py(p.value).toFixed(1)}`).join(' ');
  const last = pts.at(-1)!;
  const lx = px(parseISODate(last.date).getTime());
  return (
    <svg className="chart g-chart" viewBox={`-4 -6 ${CW + 44} ${h + 12}`} width="100%" role="img" aria-label={`${g.name} toward ${val(g.target)} ${g.unit}`}>
      <line x1={0} x2={CW} y1={py(g.target)} y2={py(g.target)} stroke="var(--muted)" strokeDasharray="4 4" />
      <text x={CW + 8} y={py(g.target) + 4}>{val(g.target)}</text>
      {showEta && <line x1={lx} y1={py(last.value)} x2={px(eta!)} y2={py(g.target)} stroke="var(--accent)" strokeOpacity={0.45} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />}
      <path className="draw" pathLength={1} d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={py(last.value)} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
    </svg>
  );
}

/** Stats → Overview: goals with a line toward the target. */
export function GoalsSection({ o }: { o: Overview }) {
  if (o.goals.length === 0) return null;
  return (
    <Card>
      <div className="between" style={{ marginBottom: 4 }}>
        <span className="eyebrow">Goals</span>
        <a className="small muted g-edit" href={href('settings/goals')}>Edit</a>
      </div>
      <div className="g-list">
        {o.goals.map((g) => (
          <div key={g.key} className="g-item">
            <GoalRow g={g} />
            <GoalChart g={g} today={o.today} />
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ---------------- weekly review ---------------- */

function Cell(props: { v: ReactNode; k: string; d?: ReactNode; warn?: boolean }) {
  return (
    <div className="rv-cell">
      <div className={`rv-v num${props.warn ? ' warn-text' : ''}`}>{props.v}</div>
      <div className="rv-k">{props.k}</div>
      {props.d !== undefined && <div className="rv-d tiny muted num">{props.d}</div>}
    </div>
  );
}

export function WeekReviewCard({ o, compact }: { o: Overview; compact?: boolean }) {
  const r: Review = o.review;
  const { week: w, prev: p } = r;
  const s = o.settings;
  const label = r.final ? 'Last week' : 'This week';

  if (compact) {
    const bits = [
      `${w.lifts} lift${w.lifts === 1 ? '' : 's'}`,
      `Z2 ${hm(w.z2Minutes)}/${hm(s.z2MinutesPerWeek)}`,
      w.proteinHit !== undefined ? `protein ${w.proteinHit}/${w.elapsed}` : undefined,
    ].filter(Boolean);
    return (
      <a className="card rv rv-compact" href={href('progress')}>
        <div className="between">
          <span className="eyebrow">{label} · review</span>
          <ChevronRight className="chev" aria-hidden="true" />
        </div>
        <div className={`h3 rv-sug${r.tone === 'warn' ? ' warn-text' : ''}`}>{r.suggestion}</div>
        <div className="small muted num">{bits.join(' · ')}</div>
      </a>
    );
  }

  const kTarget = o.kcalTarget;
  return (
    <Card className="rv">
      <div className="between">
        <span className="eyebrow">{label} · review</span>
        <span className="tiny muted">vs week before</span>
      </div>
      <div className={`h3 rv-sug${r.tone === 'warn' ? ' warn-text' : ''}`}>{r.suggestion}</div>
      <div className="rv-grid">
        <Cell v={<CountUp value={w.lifts} />} k="Lifts" d={signed(w.lifts - p.lifts)} />
        <Cell v={hm(w.z2Minutes)} k={`Z2 / ${hm(s.z2MinutesPerWeek)}`} d={`${signed(w.z2Minutes - p.z2Minutes)} min`} warn={r.z2Behind >= 45} />
        <Cell v={`${w.keyRides}/${s.keyRidesPerWeek}`} k="Key rides" d={signed(w.keyRides - p.keyRides)} />
        <Cell
          v={w.avgKcal !== undefined ? <CountUp value={w.avgKcal} /> : '–'}
          k="Avg kcal"
          d={w.avgKcal !== undefined && kTarget !== undefined ? `${signed(w.avgKcal - kTarget)} vs target` : undefined}
        />
        <Cell v={w.proteinHit !== undefined ? `${w.proteinHit}/${w.elapsed}` : '–'} k="Protein days" d={p.proteinHit !== undefined ? `${p.proteinHit}/7 before` : undefined} />
        <Cell v={w.weightChange !== undefined ? `${signed(w.weightChange, fmt1)}` : '–'} k="Weight kg" d={p.weightChange !== undefined ? `${signed(p.weightChange, fmt1)} before` : undefined} />
      </div>
      {(r.progressed.length > 0 || r.stalled.length > 0) && (
        <div className="rv-lists">
          {r.progressed.length > 0 && (
            <div className="rv-line small">
              <TrendingUp aria-hidden="true" />
              <span className="grow"><span className="muted">Up </span>{shortList(r.progressed)}</span>
            </div>
          )}
          {r.stalled.length > 0 && (
            <div className="rv-line small">
              <span className="chip warn">Stalled</span>
              <span className="grow">{shortList(r.stalled)}</span>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/** Today shows the review on Sundays (this week) and Monday mornings (last week). */
export function showReviewToday(now: Date): boolean {
  const d = now.getDay();
  return d === 0 || (d === 1 && now.getHours() < 12);
}

/* ---------------- backup reminder ---------------- */

const DISMISS_KEY = 'wrk.backupReminder.dismissedAt';
const DAY = 86_400_000;

function dismissedRecently(now: number): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return at > 0 && now - at < 3 * DAY;
  } catch {
    return false;
  }
}

export function needsBackupReminder(o: Overview): boolean {
  const last = o.settings.lastBackupAt;
  const stale = last === undefined || o.now.getTime() - last > 7 * DAY;
  const finished = o.workouts.filter(isFinished).length;
  const meaningful = finished >= 1 || o.days.length >= 3;
  return stale && meaningful && !dismissedRecently(o.now.getTime());
}

export function BackupReminder({ o }: { o: Overview }) {
  const [hidden, setHidden] = useState(false);
  const [err, setErr] = useState<string>();
  if (hidden || !needsBackupReminder(o)) return null;
  const last = o.settings.lastBackupAt;
  const days = last !== undefined ? Math.floor((o.now.getTime() - last) / DAY) : undefined;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: just hide for this session */
    }
    setHidden(true);
  };
  const run = async () => {
    try {
      if (await exportBackupFile(db)) setHidden(true);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Card className="g-backup">
      <div className="grow">
        <div className="g-backup-t">{days === undefined ? 'No backup yet' : `Last backup ${days} days ago`}</div>
        <div className="tiny muted">{err ? <span className="danger-text">Export failed: {err}</span> : 'Data lives only on this phone'}</div>
      </div>
      <button className="btn secondary sm" type="button" onClick={run}>Export now</button>
      <button className="icon-btn plain g-x" type="button" aria-label="Dismiss for 3 days" onClick={dismiss}><X /></button>
    </Card>
  );
}

/** "A, B, C, D and 9 more" — keeps the review card compact. */
function shortList(names: string[], max = 4): string {
  return names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}
