/** Short WebAudio cues for the ride timer. Unlock from a user gesture first (iOS). */

let ctx: AudioContext | undefined;

export function unlockTones() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    // A silent blip inside the gesture fully unlocks output on iOS.
    tone(0, 440, 0.01, 0.0001);
  } catch {
    /* no audio support */
  }
}

function tone(offset: number, freq: number, dur: number, peak = 0.35, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime + offset;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Countdown pip (last 3 s of a segment). */
export function pip() {
  tone(0, 880, 0.12);
}

/** Segment change: rising two-tone, longer. */
export function changeCue() {
  tone(0, 660, 0.18, 0.4, 'triangle');
  tone(0.2, 1320, 0.42, 0.4, 'triangle');
  navigator.vibrate?.([120, 60, 220]);
}

/** Plan complete: three rising notes. */
export function finishCue() {
  [523, 659, 784].forEach((f, i) => tone(i * 0.18, f, i === 2 ? 0.6 : 0.16, 0.4, 'triangle'));
  navigator.vibrate?.([200, 80, 200, 80, 400]);
}
