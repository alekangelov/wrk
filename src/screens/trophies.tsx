import {
  Award, Bike, CalendarCheck, ChevronRight, Disc3, Dumbbell, Flame, Layers, Scale, Target, Trophy, Zap, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CATEGORY_LABEL, CATEGORY_ORDER, pendingCelebrations, visibleMilestones, type Milestone, type MilestoneIcon } from '../domain/milestones';
import { scoreLabel, STREAK_MIN } from '../domain/score';
import { parseISODate } from '../domain/week';
import { href } from '../router';
import { repo } from '../store';
import { BarChart, Ring } from '../ui/charts';
import { Card, CountUp, Empty, Stat } from '../ui/kit';
import '../ui/trophies.css';
import { useGamify, type Gamify } from './gamify';
import { fmtDay } from './insights';
import type { Overview } from './overview';

const ICONS: Record<MilestoneIcon, LucideIcon> = {
  strength: Dumbbell,
  plate: Disc3,
  pr: Trophy,
  sets: Layers,
  sessions: CalendarCheck,
  z2: Bike,
  key: Zap,
  streak: Flame,
  elite: Award,
  body: Scale,
  goal: Target,
};

export function MilestoneGlyph({ icon }: { icon: MilestoneIcon }) {
  const I = ICONS[icon];
  return <I aria-hidden="true" />;
}

/** "73 / 100 kg", "312 / 500 sets", "4.5 / 10 h". Rounds down so a locked one never reads as done. */
export function fmtProgress(m: Pick<Milestone, 'current' | 'target' | 'unit'>): string {
  const f = (v: number) => (v >= 100 ? Math.floor(v).toLocaleString('en-US') : String(Math.floor(v * 10) / 10));
  return `${f(Math.min(m.current, m.target))} / ${f(m.target)} ${m.unit}`;
}

/* ---------------- Today: weekly score ---------------- */

function streakText(g: Gamify): string | undefined {
  const s = g.streak;
  if (s.alive) return `${s.current} wk streak`;
  if (s.completed > 0) return `${s.completed} wk streak · ${s.need} pts to go`;
  return undefined;
}

export function ScoreCard({ g }: { g: Gamify }) {
  const w = g.week;
  // One day in, a projection is noise: don't call Monday a "Reset week".
  const fresh = w.score === 0 || w.elapsed <= 1;
  const streak = streakText(g);
  return (
    <a className="card sc-card" href={href('progress/trophies')}>
      <Ring value={w.score / 100} size={60} stroke={6} label={`Week score ${w.score} of 100`}>
        <span className="sc-num num"><CountUp value={w.score} /></span>
      </Ring>
      <div className="grow sc-body">
        <div className="between">
          <span className="eyebrow">{fresh ? 'This week' : 'On pace for'}</span>
          {streak && (
            <span className={`sc-streak tiny num${g.streak.alive ? ' on' : ''}`}>
              <Flame aria-hidden="true" />
              {streak}
            </span>
          )}
        </div>
        <div className="h3 sc-label">{fresh ? 'Fresh week' : scoreLabel(w.projected)}</div>
        <div className="small muted sc-left">
          {w.left.length ? `Left this week: ${w.left.join(' · ')}` : 'Plan done. Recover well.'}
        </div>
      </div>
      <ChevronRight className="chev" aria-hidden="true" />
    </a>
  );
}

/** Today: score card under the week strip, plus the unlock sheet when something new unlocked. */
export function TodayScore({ o }: { o: Overview }) {
  const g = useGamify(o);
  return (
    <>
      <ScoreCard g={g} />
      <Celebration o={o} g={g} />
    </>
  );
}

/* ---------------- unlock celebration ---------------- */

/** Shows unlocked-but-not-celebrated milestones, one at a time (or as a list when many). */
export function Celebration({ o, g }: { o: Overview; g: Gamify }) {
  // Dismissed here, so the sheet doesn't flash back while the settings write round-trips.
  const [dismissed, setDismissed] = useState<string[]>([]);
  const btn = useRef<HTMLButtonElement>(null);
  const pending = pendingCelebrations(g.milestones, o.settings.celebrated).filter((m) => !dismissed.includes(m.id));
  const first = pending[0]?.id;

  useEffect(() => {
    if (first) btn.current?.focus();
  }, [first]);

  if (pending.length === 0) return null;
  const list = pending.length > 3;
  const m = pending[0]!;
  const seen = dismissed.length;

  const next = () => {
    const ids = list ? pending.map((x) => x.id) : [m.id];
    setDismissed((d) => [...d, ...ids]);
    void repo.markCelebrated(ids);
  };

  return createPortal(
    <div className="cele-back">
      <div className="cele" role="dialog" aria-modal="true" aria-labelledby="cele-title" key={list ? 'list' : m.id}>
        {list ? (
          <>
            <div className="cele-ic"><Trophy aria-hidden="true" /></div>
            <div className="eyebrow">Unlocked</div>
            <h2 className="h2" id="cele-title">{pending.length} new milestones</h2>
            <ul className="cele-list">
              {pending.map((x, j) => (
                <li key={x.id} style={{ ['--i' as string]: j }}>
                  <span className="tro-ic on"><MilestoneGlyph icon={x.icon} /></span>
                  <span className="grow">
                    <span className="cele-lt">{x.title}</span>
                    <span className="tiny muted">{x.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="cele-ic"><MilestoneGlyph icon={m.icon} /></div>
            <div className="eyebrow">Unlocked{seen + pending.length > 1 ? ` · ${seen + 1} of ${seen + pending.length}` : ''}</div>
            <h2 className="h2" id="cele-title">{m.title}</h2>
            <p className="cele-d muted">{m.description}</p>
          </>
        )}
        <button ref={btn} className="btn primary block" type="button" onClick={next}>Nice</button>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------- workout summary: unlocked chips ---------------- */

export function UnlockedChips({ ms }: { ms: Milestone[] }) {
  if (ms.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="eyebrow" style={{ marginTop: 6 }}>Unlocked</div>
      <div className="unl">
        {ms.map((m, j) => (
          <span key={m.id} className="chip solid unl-chip" style={{ ['--i' as string]: j }}>
            <MilestoneGlyph icon={m.icon} />
            {m.title}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Stats: trophies tab ---------------- */

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

function TrophyTile({ m, now }: { m: Milestone; now: Date }) {
  return (
    <div className={`tro${m.unlocked ? ' on' : ''}`} aria-label={`${m.title}, ${m.unlocked ? 'unlocked' : `locked, ${fmtProgress(m)}`}`}>
      <span className={`tro-ic${m.unlocked ? ' on' : ''}`}><MilestoneGlyph icon={m.icon} /></span>
      <div className="tro-t">{m.title}</div>
      {m.unlocked ? (
        <div className="tiny muted num">{m.date ? fmtDay(m.date, now) : 'Unlocked'}</div>
      ) : (
        <>
          <div className="bar tro-bar"><i style={{ width: `${Math.round(m.pct * 100)}%` }} /></div>
          <div className="tiny muted num">{fmtProgress(m)}</div>
        </>
      )}
    </div>
  );
}

export function TrophiesTab({ o }: { o: Overview }) {
  const g = useGamify(o);
  const weeks = [...g.history.slice(-11), g.week];
  const visible = visibleMilestones(g.milestones);
  const total = g.milestones.filter((m) => m.unlocked).length;

  return (
    <>
      <Card>
        <div className="between" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Weekly score · {weeks.length} wk</span>
          <span className="small muted">{STREAK_MIN} keeps a streak</span>
        </div>
        <BarChart
          label={`Weekly score, last ${weeks.length} weeks; this week ${g.week.score}`}
          values={weeks.map((w) => w.score)}
          labels={weeks.map((w) => SHORT.format(parseISODate(w.start)).split(' ')[0]!)}
          annotations={weeks.map((w) => String(w.score))}
          target={STREAK_MIN}
          slots={12}
        />
        <div className="grid3 tro-stats">
          <Stat v={<CountUp value={g.week.score} />} k="This week" />
          <Stat v={<span className="tro-flame"><Flame aria-hidden="true" /><CountUp value={g.streak.current} /></span>} k="Streak (wk)" />
          <Stat v={<CountUp value={g.streak.best} />} k="Best (wk)" />
        </div>
        <div className="small muted" style={{ marginTop: 10 }}>
          {g.streak.alive
            ? 'Streak alive this week.'
            : g.streak.completed > 0
              ? `Streak on the line: ${g.streak.need} more points this week.`
              : `Score ${STREAK_MIN}+ this week to start a streak.`}
          {g.week.left.length > 0 && ` Left: ${g.week.left.join(' · ')}.`}
        </div>
      </Card>

      <div className="between">
        <span className="eyebrow">Trophies</span>
        <span className="small muted num">{total} unlocked</span>
      </div>
      {visible.length === 0 && <Empty title="No trophies yet" text="Train, ride and log — milestones unlock as you go." />}
      {CATEGORY_ORDER.map((cat) => {
        const ms = visible.filter((m) => m.category === cat);
        if (ms.length === 0) return null;
        const got = ms.filter((m) => m.unlocked).length;
        return (
          <section key={cat} className="stack" style={{ gap: 8 }}>
            <div className="between">
              <span className="eyebrow">{CATEGORY_LABEL[cat]}</span>
              {got > 0 && <span className="tiny muted num">{got}</span>}
            </div>
            <div className="grid2">
              {ms.map((m) => <TrophyTile key={m.id} m={m} now={o.now} />)}
            </div>
          </section>
        );
      })}
    </>
  );
}
