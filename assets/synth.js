/*
 * The app's own synthesizer (NoiseSynth.kt and Lullaby.kt), ported to an AudioWorklet.
 * Every sound is made as it plays: no recordings, no loops. Keep it in step with the app.
 */
const TAU = 2 * Math.PI;
const { abs, cos, exp, max, min, pow, round, sin, sqrt, tanh } = Math;
const white = () => Math.random() * 2 - 1;
const pinkNoise = () => {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return () => {
    const w = white();
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    return pink * 0.11;
  };
};
const brownNoise = () => {
  let last = 0;
  return () => (last = (last + 0.02 * white()) / 1.02) * 3.5;
};
const lowPass = (rate, cutoff) => {
  const amount = 1 - exp(-TAU * cutoff / rate);
  let value = 0;
  return x => (value += (x - value) * amount);
};
/** Second-order filter, from the audio cookbook. */
const filter = (rate, cutoff, q, high) => {
  const w = TAU * cutoff / rate, alpha = sin(w) / (2 * q), a0 = 1 + alpha;
  const raw = high ? -(1 + cos(w)) : 1 - cos(w);
  const f0 = abs(raw) / 2 / a0, f1 = raw / a0, a1 = -2 * cos(w) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = f0 * (x + x2) + f1 * x1 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
};

/** Uneven swells, [seconds, strength], that together form a cycle. */
class Rhythm {
  constructor(rate, swells) {
    this.rate = rate;
    this.strengths = swells.map(s => s[1]);
    this.lengths = swells.map(s => Math.trunc(s[0] * rate));
    this.current = 0;
    this.t = 0;
  }
  next() {
    if (++this.t >= this.lengths[this.current]) {
      this.t = 0;
      this.current = (this.current + 1) % this.lengths.length;
    }
    return this.t / this.lengths[this.current];
  }
  get strength() { return this.strengths[this.current]; }
  get seconds() { return this.t / this.rate; }
}
const heartRhythm = rate => new Rhythm(rate, [[1, 1], [1.02, 0.96], [1.03, 0.93], [1.01, 0.95], [0.99, 1], [0.97, 0.98], [0.98, 0.95], [1, 0.97]]);
const DUB_AFTER = 0.31;

const brown = () => {
  const low = brownNoise(), presence = pinkNoise();
  return () => low() * 0.8 + presence() * 0.4;
};
const rain = rate => {
  const bed = pinkNoise(), chance = 70 / rate, decay = exp(-1 / (0.004 * rate));
  let drop = 0, last = 0;
  return () => {
    if (Math.random() < chance) drop = 0.3 + 0.7 * Math.random();
    drop *= decay;
    const w = white(), crackle = (w - last) * 0.5;
    last = w;
    return bed() * 0.8 + crackle * drop * 0.6;
  };
};
const womb = rate => {
  const rumble = brownNoise(), blood = pinkNoise(), rhythm = heartRhythm(rate);
  const m1 = lowPass(rate, 450), m2 = lowPass(rate, 700), h1 = lowPass(rate, 330), h2 = lowPass(rate, 330);
  const surge = (s, peak) => (s < 0 ? 0 : (s / peak) * exp(1 - s / peak));
  const thud = (s, texture, high, low, decay) => {
    if (s < 0 || s > decay * 7) return 0;
    const envelope = (1 - exp(-s / 0.005)) * exp(-s / decay);
    const turns = low * s + (high - low) * 0.03 * (1 - exp(-s / 0.03));
    return tanh(3.2 * envelope * (sin(TAU * turns) + texture * 0.5)) * 0.8;
  };
  return () => {
    rhythm.next();
    const s = rhythm.seconds, texture = h2(h1(white())) * 5;
    const rush = surge(s, 0.07) + surge(s - DUB_AFTER, 0.05) * 0.65;
    const heart = thud(s, texture, 105, 42, 0.055) + thud(s - DUB_AFTER, texture, 130, 56, 0.035) * 0.7;
    return m2(m1(blood())) * (0.35 + 1.9 * rush * rhythm.strength) + rumble() * 0.25 + heart * 0.3;
  };
};
const shush = rate => {
  const rhythm = new Rhythm(rate, [[3.9, 0.95], [4.3, 1], [3.6, 0.85], [4.6, 0.95], [4, 0.9], [3.7, 1], [4.4, 0.87], [4.1, 0.93]]);
  const hiss = [filter(rate, 2600, 0.52, true), filter(rate, 2600, 0.71, true), filter(rate, 2600, 1.93, true), filter(rate, 8500, 0.71, false)];
  const soft = lowPass(rate, 5000), push = lowPass(rate, 1.5), scale = sqrt(3 * rate / (Math.PI * 1.5));
  const smooth = x => { const c = min(1, max(0, x)); return c * c * (3 - 2 * c); };
  return () => {
    const x = rhythm.next() / 0.64;
    const out = x >= 1 ? 0 : smooth(x / 0.07) * (1 - smooth((x - 0.08) / 0.92) * 0.75 - 0.25 * x);
    let air = white();
    for (const f of hiss) air = f(air);
    return soft(air) * (out * rhythm.strength * (1 + 0.05 * push(white()) * scale) + 0.012);
  };
};
const fan = rate => {
  const air = pinkNoise(), softened = lowPass(rate, 1800), rumble = lowPass(rate, 80);
  let hum = 0;
  return () => {
    hum = (hum + 1) % rate;
    const blown = softened(air());
    return (blown - rumble(blown)) * 1.7 + sin(TAU * 120 * hum / rate) * 0.02;
  };
};
const waves = rate => {
  const water = pinkNoise(), deep = lowPass(rate, 500);
  const rhythm = new Rhythm(rate, [[9, 0.9], [7, 0.8], [11, 1], [8, 0.85], [10, 0.95], [7.5, 0.8], [12, 1], [8.5, 0.85]]);
  return () => {
    const phase = rhythm.next(), x = phase < 0.4 ? phase / 0.4 : (1 - phase) / 0.6;
    const swell = x * x * (3 - 2 * x) * rhythm.strength, w = water();
    return deep(w) * (0.35 + 0.65 * swell) + w * swell * swell * 0.9;
  };
};
const heartbeat = rate => {
  const rhythm = heartRhythm(rate);
  const bell = (t, rise, fall) => { const d = t / (t < 0 ? rise : fall); return abs(d) > 5 ? 0 : exp(-0.5 * d * d); };
  const murmurs = [[0.07, 1, 38, 1], [0.1, 1, 55, 0.6], [0.375, 0.9, 48, 0.55]].map(([at, length, hz, level]) => ({ at, length, hz, level }));
  const low = filter(rate, 60, 0.71, true), high = filter(rate, 170, 0.71, false);
  const bodyLow = filter(rate, 60, 0.71, true), bodyHigh = filter(rate, 260, 0.71, false);
  let force = 1;
  const vary = () => {
    force = rhythm.strength * (1 + 0.08 * white());
    for (const m of murmurs) {
      m.center = m.at + 0.006 * white();
      m.turns = m.hz * (1 + 0.08 * white());
      m.phase = 1.2 * white();
    }
  };
  vary();
  return () => {
    rhythm.next();
    if (rhythm.t === 0) vary();
    const s = rhythm.seconds;
    let sample = 0;
    for (const m of murmurs) {
      const t = s - m.center, loud = bell(t, 0.0216 * m.length, 0.0405 * m.length);
      if (loud) sample += m.level * loud * sin(TAU * m.turns * t + m.phase);
    }
    const thud = high(low(white())) * 23, body = bodyHigh(bodyLow(white())) * 17;
    sample += thud * 0.22 * (bell(s - 0.07, 0.027, 0.047) + 0.65 * bell(s - 0.375, 0.019, 0.035));
    return sample * force + body * (0.03 + 0.03 * bell(s - 0.2, 0.06, 0.1));
  };
};

/** A small bird some way off: short whistles that swell and fade, with long, uneven pauses. */
const bird = rate => {
  const seconds = s => Math.trunc(s * rate), r = Math.random;
  let wait = seconds(1 + 4 * r()), left = 0, pitch = 0, loud = 0, length = 0, t = 0, from = 0, to = 0, turns = 0;
  return () => {
    if (length === 0) {
      if (--wait > 0) return 0;
      if (left === 0) {
        left = 2 + Math.floor(r() * 4);
        pitch = 2700 + 1600 * r();
        loud = 0.05 + 0.03 * r();
      }
      t = 0;
      length = seconds(0.07 + 0.09 * r());
      const slide = (0.1 + 0.2 * r()) / 2 * (r() < 0.5 ? 1 : -1);
      from = pitch * (1 - slide);
      to = pitch * (1 + slide);
      pitch *= 0.96 + 0.08 * r();
    }
    const x = t / length, swell = sin(Math.PI * x);
    turns = (turns + (from + (to - from) * x) / rate) % 1;
    if (++t >= length) {
      length = 0;
      wait = --left > 0 ? seconds(0.05 + 0.1 * r()) : seconds(2.5 + 7 * r());
    }
    return sin(TAU * turns) * swell * swell * loud;
  };
};
const forest = rate => {
  const air = pinkNoise(), call = bird(rate), flutter = lowPass(rate, 5), scale = sqrt(3 * rate / (Math.PI * 5));
  const l1 = filter(rate, 250, 0.71, true), l2 = filter(rate, 2500, 0.71, false);
  const r1 = filter(rate, 2000, 0.71, true), r2 = filter(rate, 6000, 0.71, false);
  const gusts = new Rhythm(rate, [[7, 0.8], [10, 1], [6, 0.7], [9, 0.9], [8, 0.75], [11, 1], [6.5, 0.8], [9.5, 0.9]]);
  return () => {
    const phase = gusts.next(), x = phase < 0.45 ? phase / 0.45 : (1 - phase) / 0.55;
    const gust = x * x * (3 - 2 * x) * gusts.strength;
    const leaves = l2(l1(air())) * (0.45 + 0.55 * gust);
    const shimmer = 0.5 + 0.5 * max(-1, min(1, flutter(white()) * scale));
    return leaves * 2 + r2(r1(white())) * shimmer * gust * gust * 0.25 + call();
  };
};

/* The lullaby: a calm waltz composed while it plays, for piano, flute and harp over soft strings. */
const BEAT = 0.62, BAR = 3, PERIOD_BEATS = 51, BLOCK = 32;
const SCALE = [0, 2, 4, 5, 7, 9, 11];
const mod7 = d => ((d % 7) + 7) % 7;
const semitones = d => 12 * Math.floor(d / 7) + SCALE[mod7(d)];
const inChord = (d, root) => mod7(d - root) % 2 === 0 && mod7(d - root) < 6;
const PROGRESSIONS = [[0, 3, 0, 4, 0, 3, 4, 0], [0, 5, 3, 4, 0, 5, 4, 0], [0, 4, 5, 3, 0, 3, 4, 0], [0, 3, 5, 4, 0, 1, 4, 0], [0, 0, 3, 4, 0, 3, 4, 0]];
const RHYTHMS = [[[2, 1], 3], [[1, 1, 1], 2], [[1, 2], 2], [[1.5, 0.5, 1], 1], [[3], 1]];
const RESTING = [[[3], 2], [[2, 1], 1]];
const STEPS = [[1, 0.55], [2, 0.22], [0, 0.13], [3, 0.1]];
const PAIRS = [['flute', 'piano'], ['piano', 'harp'], ['harp', 'flute']];
const pick = weighted => {
  let u = Math.random() * weighted.reduce((sum, w) => sum + w[1], 0);
  for (const [item, weight] of weighted) if ((u -= weight) < 0) return item;
  return weighted[weighted.length - 1][0];
};
const rise = (at, n) => (at < n ? 0.5 - 0.5 * cos(Math.PI * at / n) : 1);

class Composer {
  previous = 4;
  number = 0;
  next() {
    const chords = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)], bars = [];
    for (let b = 0; b < 8; b++) {
      if (b === 4 || b === 5) {
        bars.push(bars[b - 4]);
        this.previous = bars[b][bars[b].length - 1].degree;
        continue;
      }
      const rhythm = b === 7 ? [3] : pick(b === 3 ? RESTING : RHYTHMS);
      let beat = 0;
      bars.push(rhythm.map((beats, j) => {
        const last = j === rhythm.length - 1;
        const degree = b === 7 ? this.near(d => mod7(d) === 0)
          : j === 0 || (b === 3 && last) ? this.near(d => inChord(d, chords[b])) : this.step();
        this.previous = degree;
        const through = ((b % 4) + beat / BAR) / 4;
        const expression = (0.9 + 0.16 * sin(Math.PI * through) - 0.08 * through) * (1 + 0.03 * (degree - 4.5));
        beat += beats;
        return { beats, degree, velocity: (0.86 + 0.05 * Math.random() + (j === 0 ? 0.04 : 0)) * expression };
      }));
    }
    return { number: this.number++, chords, bars };
  }
  near(fits) {
    const options = [];
    for (let d = 0; d <= 9; d++) {
      const k = abs(d - this.previous);
      if (fits(d)) options.push([d, k === 0 ? 0.5 : k <= 2 ? 1.2 : k <= 4 ? 0.35 : 0.04]);
    }
    return pick(options);
  }
  step() {
    if (mod7(this.previous) === 6) return min(9, this.previous + 1);
    for (let i = 0; i < 20; i++) {
      const size = pick(STEPS), up = Math.random() < 0.5 + (4.5 - this.previous) * 0.08;
      const d = this.previous + (up ? size : -size);
      if (d >= 0 && d <= 9) return d;
    }
    return this.previous;
  }
}

const LEVEL = { piano: 0.398, flute: 0.193, harp: 0.522 };
const uneven = () => (Math.random() - 0.5) * 0.016;
/** Who plays what: one instrument asks, another answers, and the repeat swaps them. Times in seconds. */
const arrange = ({ number, chords, bars }) => {
  const cues = [], [ask, answer] = PAIRS[number % 3];
  const add = (beat, delay, who, degree, beats, velocity, ring = 1) =>
    cues.push({ at: beat * BEAT + delay, who, hz: 440 * pow(2, (semitones(degree) - 9) / 12), seconds: beats * BEAT, velocity, ring });
  const chord = (start, root, who, strings) => {
    [root - 7, root - 3, root + 2].forEach((d, k) => add(start + k, uneven(), who, d, 1, (who === 'piano' ? 0.24 : 0.3) * (k ? 0.8 : 1), 0.6));
    for (const d of [root - 7, root - 5, root - 3]) add(start, 0, 'strings', d, BAR, strings);
  };
  const secondVoice = (degree, root, up) => {
    if (!inChord(degree, root)) return degree + 2 * up;
    do degree += up; while (!inChord(degree, root));
    return degree;
  };
  for (let pass = 0; pass < 2; pass++) for (let b = 0; b < 8; b++) {
    const start = (pass * 8 + b) * BAR, root = chords[b];
    const tune = (pass === 0 ? b === 4 || b === 5 : b < 4) ? answer : ask;
    const second = b >= 6 ? answer : pass === 1 && b < 4 ? ask : null;
    let beat = start;
    for (const note of bars[b]) {
      const delay = uneven();
      const play = (who, degree, late, velocity) => add(beat, delay + late, who, degree, note.beats * (who === 'flute' ? 0.95 : 1), LEVEL[who] * velocity);
      play(tune, note.degree, 0, note.velocity);
      if (second) play(second, secondVoice(note.degree, root, second === 'flute' ? 1 : -1), 0.012, 0.65 * note.velocity);
      beat += note.beats;
    }
    chord(start, root, tune === 'harp' || second === 'harp' ? 'piano' : 'harp', pass === 1 && b >= 6 ? 0.026 : pass === 1 ? 0.02 : 0.013);
  }
  chord(16 * BAR, 0, 'harp', 0.013);
  return cues.sort((a, b) => a.at - b.at);
};

/** One sounding note. Piano and harp are decaying partials; flute and strings are shaped tones. */
class Note {
  constructor(cue, wait, rate) {
    const { who, hz: f, velocity: vel, seconds } = cue;
    Object.assign(this, { who, vel, wait, rate, age: 0, partials: [], noise: 1, smoothed: 0, noiseLength: 0 });
    const shape = (length, attack, release) => {
      this.length = round(length * rate);
      this.attack = attack * rate;
      this.release = release * rate;
    };
    const add = (hz, fast, slow, fastDecay, slowDecay, phase = 0) => {
      const w = TAU * hz / rate;
      this.partials.push({ w, x: cos(phase), y: sin(phase), c: cos(w), s: sin(w), fast, slow, fastDecay, slowDecay, vibrato: Math.random() * TAU });
    };
    const touch = (length, level, decay, smoothing, rises) =>
      Object.assign(this, { noiseLength: Math.trunc(length * rate), noiseLevel: level, noiseDecay: exp(-1 / (decay * rate)), noiseSmoothing: smoothing, rises });
    if (who === 'piano') {
      shape(3.2, 0.004, 0.35);
      const t1 = 2.4 * sqrt(262 / f);
      for (let n = 1; n <= 8; n++) {
        const fn = n * f * sqrt(1 + 0.00035 * n * n);
        if (fn > rate / 2.3) break;
        const strings = n <= 3 ? 2 : 1, tau = t1 / (1 + 0.4 * (n - 1));
        const a = vel * pow(n, -1.25) * exp(-(n - 1) * (1 - vel) * 0.9) / strings;
        for (let p = 0; p < strings; p++) add(fn * (p ? 1.0007 : 1), 0.55 * a, 0.45 * a, exp(-1 / (tau * 0.2 * rate)), exp(-1 / (tau * rate)));
      }
      touch(0.03, 0.04 * vel, 0.008, 0.25, true);
    } else if (who === 'harp') {
      shape(6, 0.003, 1);
      const t1 = 5.5 * cue.ring * pow(262 / f, 0.6);
      for (let n = 1; n <= 10; n++) {
        const fn = n * f * (1 + 0.00008 * n * n);
        if (fn > rate / 2.3) break;
        const a = 0.3 * vel * abs(sin(n * Math.PI * 0.42)) / (n * n) * exp(-(n - 1) * (0.25 + 0.4 * (1 - vel)));
        const decay = exp(-1 / (t1 / (1 + 0.6 * (n - 1)) * rate));
        if (n <= 2) { add(fn, a * 0.7, 0, decay, 1); add(fn + 0.35, a * 0.3, 0, decay, 1); } else add(fn, a, 0, decay, 1);
      }
      touch(0.012, 0.02 * vel, 0.003, 0.2, false);
    } else if (who === 'flute') {
      shape(seconds + 0.12, 0.07, 0.12);
      add(f);
      this.noiseDecay = exp(-1 / (0.03 * rate));
    } else {
      shape(seconds + 0.8, 0.8, 0.8);
      for (const detune of [0.9977, 1.0023]) add(f * detune, 0, 0, 1, 1, Math.random() * TAU);
    }
  }
  swell(a) {
    const at = min(a, this.length), left = this.length - this.release;
    return rise(at, this.attack) * (at > left ? 0.5 + 0.5 * cos(Math.PI * (at - left) / this.release) : 1);
  }
  /** Adds the note to [out]; returns whether it goes on. */
  render(out, sum) {
    const from = this.wait, count = min(BLOCK - from, this.length - this.age), to = from + count;
    this.wait = 0;
    if (count <= 0) return false;
    if (this.who === 'piano' || this.who === 'harp') {
      sum.fill(0);
      let sounding = false;
      for (const p of this.partials) {
        if (p.fast + p.slow < 1e-5) continue;
        sounding = true;
        for (let i = from; i < to; i++) {
          sum[i] += (p.fast + p.slow) * p.y;
          const nx = p.x * p.c - p.y * p.s;
          p.y = p.x * p.s + p.y * p.c;
          p.x = nx;
          p.fast *= p.fastDecay;
          p.slow *= p.slowDecay;
        }
      }
      for (let i = from; i < to; i++) {
        const a = this.age + i - from;
        let v = sum[i] * rise(a, this.attack) * (a > this.length - this.release ? (this.length - a) / this.release : 1);
        if (a < this.noiseLength) {
          this.smoothed += (white() - this.smoothed) * this.noiseSmoothing;
          v += this.smoothed * this.noiseLevel * this.noise * (this.rises ? rise(a, this.attack) : 1);
          this.noise *= this.noiseDecay;
        }
        out[i] += v;
      }
      if (!sounding && this.age + count >= this.noiseLength) return false;
    } else {
      const flute = this.who === 'flute', t = this.age / this.rate;
      const depth = flute ? 0.004 * min(1, max(0, (t - 0.25) / 0.4)) : 0.0015;
      const tremolo = flute ? 1 + 0.03 * sin(TAU * 2.1 * t) : 1;
      const begin = this.swell(this.age), step = (this.swell(this.age + count) - begin) / count;
      for (const p of this.partials) {
        const w = p.w * (1 + depth * sin(TAU * (flute ? 4.8 : 5.2) * t + (flute ? 0 : p.vibrato)));
        const c = cos(w), s = sin(w);
        for (let i = from; i < to; i++) {
          const nx = p.x * c - p.y * s;
          p.y = p.x * s + p.y * c;
          p.x = nx;
          const twice = 2 * nx, s2 = twice * p.y, s3 = twice * s2 - p.y, s4 = twice * s3 - s2;
          let v;
          if (flute) {
            const n = white();
            this.smoothed += (n - this.smoothed) * 0.35;
            v = (p.y + 0.32 * s2 + 0.1 * s3 + 0.04 * s4) * tremolo + (n - this.smoothed) * (0.03 + 0.1 * this.noise);
            this.noise *= this.noiseDecay;
          } else v = p.y + 0.45 * s2 + 0.25 * s3 + 0.12 * s4 + 0.06 * (twice * s4 - s3);
          out[i] += this.vel * (begin + step * (i - from)) * v;
        }
        const keep = 1.5 - 0.5 * (p.x * p.x + p.y * p.y);
        p.x *= keep;
        p.y *= keep;
      }
    }
    this.age += count;
    return this.age < this.length;
  }
}

const reverb = rate => {
  const line = ms => ({ buffer: new Float32Array(max(1, round(ms * rate / 1000))), i: 0, damped: 0 });
  const combs = [29.7, 37.1, 41.1, 43.7].map(line), passes = [5, 1.7].map(line);
  return x => {
    let s = 0;
    for (const l of combs) {
      const y = l.buffer[l.i];
      l.damped = y * 0.6 + l.damped * 0.4;
      l.buffer[l.i] = x + l.damped * 0.83;
      l.i = (l.i + 1) % l.buffer.length;
      s += y;
    }
    s *= 0.25;
    for (const l of passes) {
      const b = l.buffer[l.i], y = -0.7 * s + b;
      l.buffer[l.i] = s + 0.7 * y;
      l.i = (l.i + 1) % l.buffer.length;
      s = y;
    }
    return x * 0.78 + s * 0.36;
  };
};

const lullaby = rate => {
  const composer = new Composer(), room = reverb(rate), dry = new Float64Array(BLOCK), sum = new Float64Array(BLOCK);
  let notes = [], cues = [], now = 0, position = BLOCK, periods = 0;
  const periodStart = n => (0.3 + n * PERIOD_BEATS * BEAT) * rate;
  return () => {
    if (position === BLOCK) {
      if (now + BLOCK + 0.05 * rate >= periodStart(periods)) {
        const start = periodStart(periods++);
        for (const cue of arrange(composer.next())) cues.push({ ...cue, frame: round(start + cue.at * rate) });
      }
      while (cues.length && cues[0].frame < now + BLOCK) {
        const cue = cues.shift();
        if (notes.length < 48) notes.push(new Note(cue, max(0, cue.frame - now), rate));
      }
      dry.fill(0);
      notes = notes.filter(note => note.render(dry, sum));
      now += BLOCK;
      position = 0;
    }
    return room(dry[position++]);
  };
};

/** Each sound and its level, measured in the app so that none is louder than the others. */
const SOUNDS = {
  white: [() => () => white() * 0.5, 0.3],
  pink: [pinkNoise, 0.68],
  brown: [brown, 0.82],
  rain: [rain, 0.73],
  womb: [womb, 1.3],
  shush: [shush, 0.7],
  fan: [fan, 0.68],
  waves: [waves, 1.02],
  heartbeat: [heartbeat, 0.8],
  lullaby: [lullaby, 1],
  forest: [forest, 0.84],
};

class Murmulu extends AudioWorkletProcessor {
  constructor() {
    super();
    this.playing = new Map();
    this.subsonic = [lowPass(sampleRate, 28), lowPass(sampleRate, 28)];
    this.port.onmessage = ({ data: mix }) => {
      for (const id of mix) if (!this.playing.has(id)) this.playing.set(id, { next: SOUNDS[id][0](sampleRate), level: SOUNDS[id][1], presence: 0 });
      for (const [id, voice] of this.playing) voice.target = mix.includes(id) ? 1 : 0;
    };
  }
  process(_, [channels]) {
    const out = channels[0], step = 1 / (2 * sampleRate); // in or out of the mix over two seconds
    for (const [id, voice] of this.playing) {
      for (let i = 0; i < out.length; i++) {
        voice.presence = voice.target > voice.presence ? min(1, voice.presence + step) : max(voice.target, voice.presence - step);
        out[i] += voice.next() * voice.level * voice.presence * (2 - voice.presence);
      }
      if (!voice.target && !voice.presence) this.playing.delete(id);
    }
    for (let i = 0; i < out.length; i++) {
      let x = out[i];
      for (const low of this.subsonic) x -= low(x);
      const size = abs(x);
      out[i] = size <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * tanh((size - 0.8) / 0.2));
    }
    for (let c = 1; c < channels.length; c++) channels[c].set(out);
    return true;
  }
}
registerProcessor('murmulu', Murmulu);
