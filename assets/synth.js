/*
 * The app's own synthesizer (NoiseSynth.kt, Lullaby.kt and Songs.kt), ported to an AudioWorklet.
 * Every sound is made as it plays: there are no recordings. Keep it in step with the app.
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

/** Between two numbers, by chance. */
const some = (a, b) => a + (b - a) * Math.random();
const count = (a, b) => Math.floor(some(a, b + 1));
const steps = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
/** The birds: their own pitch, how loud, how many notes in a call, the pauses between notes and between calls, and note n as [from, to, seconds, warble]. */
const BIRDS = [
  { voice: [1600, 1900], loud: 0.022, notes: () => count(3, 6), gap: () => some(0.05, 0.12), pause: [4, 11],
    note: v => { const p = v * steps[count(0, 4)]; return [p, p * some(0.95, 1.05), some(0.12, 0.28)]; } },
  { voice: [3150, 3450], loud: 0.016, notes: () => 2 * count(2, 3), gap: n => (n % 2 ? 0.06 : 0.25), pause: [6, 14],
    note: (v, n) => { const p = n % 2 ? v * 0.8 : v; return [p, p * 0.97, some(0.13, 0.17)]; } },
  { voice: [560, 640], loud: 0.065, notes: () => count(3, 5), gap: () => some(0.15, 0.35), pause: [7, 15],
    note: (v, n) => { const p = n === 1 ? v * 1.06 : v; return [p, p * 0.92, n === 1 ? some(0.5, 0.6) : some(0.3, 0.4)]; } },
  { voice: [3100, 3500], loud: 0.014, notes: () => 1, gap: () => 0.1, pause: [5, 13],
    note: v => [v, v * 0.9, some(0.7, 1.3), 0.07] },
  { voice: [2900, 3300], loud: 0.008, notes: () => count(1, 4), gap: () => some(0.4, 1.1), pause: [3, 9],
    note: v => [v, v * 1.2, some(0.04, 0.07)] },
];
/** A bird some way off: calls of a few notes that swell and fade, with long, uneven pauses. */
const bird = (rate, kind) => {
  const seconds = s => Math.trunc(s * rate), voice = some(...kind.voice);
  let wait = seconds(some(1, 9)), notes = 0, note = 0, loud = 0, length = 0, t = 0, from, to, warble, turns = 0, warbled = 0;
  return () => {
    if (length === 0) {
      if (--wait > 0) return 0;
      if (note === notes) {
        note = 0;
        notes = kind.notes();
        loud = kind.loud * some(0.75, 1.25);
      }
      t = 0;
      [from, to, length, warble = 0] = kind.note(voice, note);
      length = seconds(length);
    }
    const x = t / length, swell = sin(Math.PI * x);
    let pitch = from + (to - from) * x;
    if (warble) {
      warbled = (warbled + 20 / rate) % 1;
      pitch *= 1 + warble * sin(TAU * warbled);
    }
    turns = (turns + pitch / rate) % 1;
    if (++t >= length) {
      length = 0;
      wait = seconds(++note < notes ? kind.gap(note) : some(...kind.pause));
    }
    return sin(TAU * turns) * swell * swell * loud;
  };
};
/** A cricket in the grass: chirps of a few soft pulses at a steady pace, and now and then a rest. */
const cricket = (rate, pitch, pulses, pulseSeconds, pause, loud) => {
  const seconds = s => Math.trunc(s * rate), length = seconds(pulseSeconds);
  let wait = seconds(some(0.5, 3.5)), left = 0, chirps = 0, t = 0, playing = false, turns = 0;
  return () => {
    if (!playing) {
      if (--wait > 0) return 0;
      left ||= count(...pulses);
      chirps ||= count(15, 44);
      playing = true;
      t = 0;
    }
    turns = (turns + pitch / rate) % 1;
    const swell = sin(Math.PI * t / length);
    if (++t >= length) {
      playing = false;
      wait = --left > 0 ? length : seconds(--chirps > 0 ? some(...pause) : some(3, 9));
    }
    return sin(TAU * turns) * swell * swell * loud;
  };
};
/** Water some way off: a full, warm rush whose slow swells never line up. */
const waterfall = rate => {
  const chain = (source, ...filters) => () => filters.reduce((x, f) => f(x), source());
  const low = hz => filter(rate, hz, 0.71, false), high = hz => filter(rate, hz, 0.71, true);
  const body = chain(pinkNoise(), high(90), low(900), low(1200)), rumble = chain(brownNoise(), low(250), low(250));
  const spray = chain(pinkNoise(), high(1000), low(2200), low(2200), low(2200));
  let t = 0;
  return () => {
    const wave = seconds => sin(TAU * t / (seconds * rate));
    t++;
    return (body() * 2.2 + rumble() * 0.4 + spray() * 0.12 * (1 + 0.25 * wave(11))) * (1 + 0.06 * wave(17) + 0.05 * wave(29) + 0.04 * wave(43));
  };
};
const forest = rate => {
  const voices = [waterfall(rate), ...BIRDS.map(kind => bird(rate, kind)),
    cricket(rate, 4500, [3, 4], 0.02, [0.55, 0.65], 0.006), cricket(rate, 4750, [2, 3], 0.016, [0.75, 0.9], 0.004),
    cricket(rate, 4300, [40, 120], 0.012, [2, 6], 0.0025)]; // the last one trills, then rests
  return () => { let sum = 0; for (const voice of voices) sum += voice(); return sum; };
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
/** Played as a person would: swelling toward the middle of each four-bar phrase, and a little louder up high. */
const expression = (bar, beat, degree, barBeats) => {
  const through = ((bar % 4) + beat / barBeats) / 4;
  return (0.9 + 0.16 * sin(Math.PI * through) - 0.08 * through) * (1 + 0.03 * (degree - 4.5));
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
        const velocity = (0.86 + 0.05 * Math.random() + (j === 0 ? 0.04 : 0)) * expression(b, beat, degree, BAR);
        beat += beats;
        return { beats, degree, velocity };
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
const hertz = semitonesFromC4 => 440 * pow(2, (semitonesFromC4 - 9) / 12);
const secondVoice = (degree, root, up) => {
  if (!inChord(degree, root)) return degree + 2 * up;
  do degree += up; while (!inChord(degree, root));
  return degree;
};
/** Who plays what: one instrument asks, another answers, and the repeat swaps them. Times in seconds. */
const arrange = ({ number, chords, bars }) => {
  const cues = [], [ask, answer] = PAIRS[number % 3];
  const add = (beat, delay, who, degree, beats, velocity, ring = 1) =>
    cues.push({ at: beat * BEAT + delay, who, hz: hertz(semitones(degree)), seconds: beats * BEAT, velocity, ring });
  const chord = (start, root, who, strings) => {
    [root - 7, root - 3, root + 2].forEach((d, k) => add(start + k, uneven(), who, d, 1, (who === 'piano' ? 0.24 : 0.3) * (k ? 0.8 : 1), 0.6));
    for (const d of [root - 7, root - 5, root - 3]) add(start, 0, 'strings', d, BAR, strings);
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
  return cues;
};
const composedLullaby = () => {
  const composer = new Composer();
  return () => ({ cues: arrange(composer.next()), seconds: PERIOD_BEATS * BEAT });
};

/*
 * Songs in the public domain, played from their scores (Songs.kt has the source of each one). Written in C major and
 * played [tonic] semitones higher, almost as in LilyPond: ' is an octave up, a number the length, ~ goes on with the
 * note before. The chords are degrees and beats, with a comma for an octave down. In a figure, b is the bass, f its
 * fifth, c two notes above it, l and h the lower and the higher one.
 */
const IN_FOUR = [[1, "bcfc"], [0.5, "blhlflhl"]];
const IN_SIX = [[0.5, "blhflh"], [0.5, "b-cf-c"]];
const SONGS = {
  brahms: {
    beatSeconds: 0.75, barBeats: 3, leadIn: 1, answerFrom: 4, togetherFrom: 8,
    lead: "e8 e",
    tune: "g4. e8 e4 | g2 e8 g | c'4 b4. a8 | a4 g d8 e | f4 d d8 e | f2 d8 f | b8 a g4 b | c'2 c8 c | c'2 a8 f | g2 e8 c | f4 g a | g2 c8 c | c'2 a8 f | g2 e8 c | f4 e d | c2.",
    chords: "I3 I3 I3 V3 V3 V3 V3 I3 IV3 I3 V3 I3 IV3 I3 V3 I3",
    figures: [[1.0, "bcc"], [0.5, "blhlhl"]],
  },
  twinkle: {
    beatSeconds: 0.8, barBeats: 2, answerFrom: 8, togetherFrom: 16,
    tune: "c4 c | g g | a a | g2 | f4 f | e e | d d | c2 | g4 g | f f | e e | d2 | g4 g | f f | e e | d2 | c4 c | g g | a a | g2 | f4 f | e e | d d | c2",
    chords: "I2 I2 IV2 I2 V2 I2 V2 I2 I2 V2 I2 V2 I2 V2 I2 V2 I2 I2 IV2 I2 V2 I2 V2 I2",
    figures: IN_FOUR,
  },
  schubert: {
    beatSeconds: 0.95, barBeats: 4, tonic: 5, answerFrom: 4, togetherFrom: 6,
    tune: "e4 g d8. e16 f4 | e8 e d16 c b, c d4 g, | e4 g d8. e16 f4 | e8 e d16 e f d c2 | d4. d8 e8. d16 c4 | g4 f8 e d4 g, | e4 g d8. e16 f4 | e8 e d16 e f d c2",
    chords: "I2 V,2 I2 V,2 I2 V,2 I1 V,1 I2 V,2 I2 I2 V,2 I2 V,2 I1 V,1 I2",
    figures: [...IN_FOUR].reverse(),
  },
  prince: {
    beatSeconds: 0.8, barBeats: 3, answerFrom: 8, togetherFrom: 12,
    tune: "e8 f e d c d | c2. | c8 f f f g a | g2. | d8 c# d d c# d | f2. | e8 e e f e f | g2. | a8 a a a g# a | c'2. | g8 g g g f# g | c'2. | f8 g f e f g | d2. | e8 f e d c d | c2 r8 e | g4. ~16 f# f e f d | c2.",
    chords: "I1.5 V1.5 I3 IV3 I3 V3 V3 I3 I3 IV3 IV3 I3 I3 V3 V3 I1.5 V1.5 I3 V3 I3",
    figures: IN_SIX,
  },
  silent: {
    beatSeconds: 0.95, barBeats: 3, answerFrom: 4, togetherFrom: 8,
    tune: "g8. a16 g8 e4. | g8. a16 g8 e4. | d'4 d'8 b4. | c'4 c'8 g4. | a4 a8 c'8. b16 a8 | g8. a16 g8 e4. | a4 a8 c'8. b16 a8 | g8. a16 g8 e4. | d'4 d'8 f'8. d'16 b8 | c'4. e' | c'8. g16 e8 g8. f16 d8 | c2.",
    chords: "I3 I3 V3 I3 IV3 I3 IV3 I3 V3 I3 I1.5 V1.5 I3",
    figures: IN_SIX,
  },
  jacques: {
    beatSeconds: 0.75, barBeats: 4, tonic: 5, round: 2, answerFrom: 4, togetherFrom: 8,
    tune: "c4 d e c | c d e c | e f g2 | e4 f g2 | g8 a g f e4 c | g8 a g f e4 c | c g, c2 | c4 g, c2 | c4 d e c | c d e c | e f g2 | e4 f g2 | g8 a g f e4 c | g8 a g f e4 c | c g, c2 | c4 g, c2",
    chords: "I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2 I1 V,1 I2",
    figures: IN_FOUR,
  },
  joy: {
    beatSeconds: 0.8, barBeats: 4, tonic: 5, answerFrom: 4, togetherFrom: 8,
    tune: "e4 e f g | g f e d | c c d e | e4. d8 d2 | e4 e f g | g f e d | c c d e | d4. c8 c2 | d4 d e c | d e8 f e4 c | d e8 f e4 d | c d g,2 | e4 e f g | g f e d | c c d e | d4. c8 c2",
    chords: "I4 I3 V,1 I4 I2 V,2 I4 I3 V,1 I4 V,2 I2 V,2 I2 V,2 I2 V,2 I1 V,1 vi,1 ii,1 V,2 I4 I3 V,1 I4 V,2 I2",
    figures: IN_FOUR,
  },
  canon: {
    beatSeconds: 1, barBeats: 4, tonic: 3, round: 2, answerFrom: 0, togetherFrom: 0,
    tune: "e'4 d' c' b | a g a b | c' b a g | f e f d | c8 e g f e c e d | c a, c g f a g f | e c d b c' e' g' g | a f g e c c' c'8. b16",
    chords: "I1 V,1 vi,1 iii,1 IV,1 I,1 IV,1 V,1 I1 V,1 vi,1 iii,1 IV,1 I,1 IV,1 V,1 I1 V,1 vi,1 iii,1 IV,1 I,1 IV,1 V,1 I1 V,1 vi,1 iii,1 IV,1 I,1 IV,1 V,1",
    figures: [[0.5, "bc"], [0.25, "blhl"]],
  },
  nana: {
    beatSeconds: 0.95, barBeats: 2, leadIn: 0.5, answerFrom: 4, togetherFrom: 8,
    tune: "g4 e8 f | g4. g8 | a8 g f e | d4. a8 | a4 b8 a | g4 e8 g | f8 f e d | g2 | g4 e8 f | g4. g8 | a8 g f e | d4. a8 | a4 b8 a | g4 e8 g | f8 f e d | c2",
    chords: "I2 I2 V,2 V,2 IV,2 I2 V,2 V,2 I2 I2 V,2 V,2 IV,2 I2 V,2 I2",
    figures: IN_FOUR,
  },
};
const readChords = written => {
  let at = 0;
  return [...written.matchAll(/([iIvV]+)(,*)([0-9.]+)/g)].map(([, degree, low, beats]) => {
    const chord = { at, beats: +beats, root: ['I', 'ii', 'iii', 'IV', 'V', 'vi'].indexOf(degree) - 7 * low.length };
    at += chord.beats;
    return chord;
  });
};
/** The notes and how many beats they take. */
const readTune = written => {
  const tones = [];
  let at = 0, beats = 0;
  for (const [, name, sharp, octave, number, dots] of written.matchAll(/([a-gr~])(#?)([',]*)([0-9]*)([.]*)/g)) {
    if (number) beats = 4 / number * (2 - pow(0.5, dots.length));
    if (name === '~') tones[tones.length - 1].beats += beats;
    else if (name !== 'r') {
      const octaves = octave.split("'").length - octave.split(',').length;
      tones.push({ at, beats, degree: 'cdefgab'.indexOf(name) + 7 * octaves, sharp: sharp ? 1 : 0 });
    }
    at += beats;
  }
  return { tones, beats: at };
};
/** [degree] in the octave from E2 up, where a bass is deep but a phone still plays its overtones. */
const bassOf = (degree, tonic) => {
  let low = mod7(degree);
  while (semitones(low) + tonic > -9) low -= 7;
  return low;
};
/** Two notes of each chord, between the bass and the tune, that move as little as they can from the two before. */
const voiceHalfChords = (chords, tune, tonic) => {
  let before;
  for (const chord of chords) {
    const { at, beats, root } = chord, third = mod7(root + 2);
    const sung = min(...tune.filter(n => n.at < at + beats && n.at + n.beats > at).map(n => n.degree));
    const others = mod7(root) === 4 ? [mod7(root + 6)] : [mod7(root), mod7(root + 4)];
    let best = Infinity;
    for (let low = bassOf(root, tonic) + 1; low < sung; low++) for (let high = low + 2; high <= min(low + 5, sung - 1); high++) {
      if (!(mod7(low) === third && others.includes(mod7(high))) && !(mod7(high) === third && others.includes(mod7(low)))) continue;
      const moves = before ? abs(before[0] - low) + abs(before[1] - high) : 0;
      const cost = moves + 0.2 * abs((semitones(low) + semitones(high)) / 2 + tonic + 4);
      if (cost < best) { best = cost; chord.half = [low, high]; }
    }
    before = chord.half;
  }
};
/** A song over and over, each verse by another pair of instruments. The first goes straight to the tune. */
const songScore = ({ beatSeconds, barBeats, tonic = 0, leadIn = 0, round: apart = 0, answerFrom, togetherFrom, lead = '', tune: written, chords: harmony, figures }) => {
  const chords = readChords(harmony), tune = readTune(written).tones, up = readTune(lead);
  const last = chords[chords.length - 1], length = last.at + last.beats;
  const tones = [...up.tones.map(n => ({ ...n, at: n.at - up.beats })), ...tune];
  const passOf = beat => (beat >= togetherFrom * barBeats ? 1 : 0);
  voiceHalfChords(chords, tune, tonic);
  let verse = 0;
  return () => {
    const start = verse === 0 ? up.beats : 2 * barBeats, [step, pattern] = figures[verse % figures.length], [ask, answer] = PAIRS[verse % 3];
    const backing = ask === 'harp' || answer === 'harp' ? 'piano' : 'harp', cues = [];
    const add = (beat, delay, who, degree, beats, velocity, ring = 1, sharp = 0) =>
      cues.push({ at: beat * beatSeconds + delay, who, hz: hertz(semitones(degree) + tonic + sharp), seconds: beats * beatSeconds, velocity, ring });
    const accompany = (chord, from) => {
      const at = from + chord.at, inner = (degree, beat) => add(beat, uneven(), backing, degree, step, backing === 'piano' ? 0.2 : 0.27, 0.6);
      for (let k = 0; k < Math.trunc(chord.beats / step); k++) {
        const beat = at + k * step, what = pattern[k % pattern.length];
        if (what === 'b') add(beat, uneven(), 'piano', bassOf(chord.root, tonic), step, k === 0 && chord.beats >= 2 ? 0.36 : 0.3);
        if (what === 'f') add(beat, uneven(), 'piano', bassOf(chord.root + 4, tonic), step, 0.27);
        if (what === 'l' || what === 'c') inner(chord.half[0], beat);
        if (what === 'h' || what === 'c') inner(chord.half[1], beat);
      }
      for (const d of [-7, -5, -3]) add(at, 0, 'strings', chord.root + d, chord.beats, passOf(chord.at) ? 0.02 : 0.013);
    };
    if (verse > 0) for (const chord of chords) if (chord.at < start) accompany(chord, 0);
    for (const chord of chords) accompany(chord, start);
    for (const { at, beats, degree, sharp } of tones) {
      const bar = max(0, Math.trunc(at / barBeats)), beat = max(0, at) - bar * barBeats, delay = uneven();
      const part = at >= 0 && beat >= barBeats - leadIn ? bar + 1 : bar; // the notes that lead into a bar belong to it
      const velocity = 0.88 * expression(bar % 8, beat, degree, barBeats);
      const play = (who, d, share, s, later = 0, late = 0) =>
        add(start + at + later, delay + late, who, d, beats * (who === 'flute' ? 0.95 : 1), LEVEL[who] * share * velocity, 1, s);
      if (part < togetherFrom) {
        play(part < answerFrom ? ask : answer, degree, 1, sharp);
        continue;
      }
      const [first, other] = answer === 'flute' ? [answer, ask] : [ask, answer];
      play(first, degree, 1, sharp);
      if (apart) play(other, degree, 0.65, sharp, apart * barBeats, 0.012);
      else play(other, secondVoice(degree, chords.findLast(c => c.at <= max(at, 0)).root, -1), 0.65, 0, 0, 0.012);
    }
    verse++;
    return { cues, seconds: (start + length) * beatSeconds };
  };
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

/** Plays a score, a passage at a time, a little ahead. */
const ensemble = score => rate => {
  const next = score(), room = reverb(rate), dry = new Float64Array(BLOCK), sum = new Float64Array(BLOCK);
  let notes = [], cues = [], now = 0, position = BLOCK, start = 0.3;
  return () => {
    if (position === BLOCK) {
      if (now + BLOCK + 0.05 * rate >= start * rate) {
        const passage = next();
        for (const cue of passage.cues) cues.push({ ...cue, frame: round((start + cue.at) * rate) });
        cues.sort((a, b) => a.frame - b.frame); // the end of a round still sounds in the next passage
        start += passage.seconds;
      }
      while (cues.length && cues[0].frame < now + BLOCK) {
        const cue = cues.shift();
        if (notes.length === 48) notes.splice(notes.reduce((old, n, i) => (n.age / n.length > notes[old].age / notes[old].length ? i : old), 0), 1);
        notes.push(new Note(cue, max(0, cue.frame - now), rate));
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
  lullaby: [ensemble(composedLullaby), 1],
  forest: [forest, 0.65],
  brahms: [ensemble(() => songScore(SONGS.brahms)), 0.86],
  twinkle: [ensemble(() => songScore(SONGS.twinkle)), 0.86],
  schubert: [ensemble(() => songScore(SONGS.schubert)), 0.92],
  prince: [ensemble(() => songScore(SONGS.prince)), 0.81],
  silent: [ensemble(() => songScore(SONGS.silent)), 0.83],
  jacques: [ensemble(() => songScore(SONGS.jacques)), 0.84],
  joy: [ensemble(() => songScore(SONGS.joy)), 0.9],
  canon: [ensemble(() => songScore(SONGS.canon)), 0.7],
  nana: [ensemble(() => songScore(SONGS.nana)), 0.82],
};

class Murmulu extends AudioWorkletProcessor {
  constructor() {
    super();
    this.playing = new Map();
    this.subsonic = [lowPass(sampleRate, 28), lowPass(sampleRate, 28)];
    this.on = false;
    this.heard = 0; // 0 to 1: the sound comes in and goes away over five seconds, as in the app
    this.port.onmessage = ({ data: { mix, on } }) => {
      this.on = on;
      if (!mix.length) return; // the last sounds go away as they were
      const silent = this.heard === 0;
      if (silent) for (const id of this.playing.keys()) if (!mix.includes(id)) this.playing.delete(id);
      for (const id of mix) if (!this.playing.has(id)) this.playing.set(id, { next: SOUNDS[id][0](sampleRate), level: SOUNDS[id][1], presence: silent ? 1 : 0 });
      for (const [id, voice] of this.playing) voice.target = mix.includes(id) ? 1 : 0;
    };
  }
  process(_, [channels]) {
    const out = channels[0], step = 1 / (2 * sampleRate), fade = 1 / (5 * sampleRate); // in or out of the mix over two seconds
    if (!this.on && !this.heard) return true;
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
      this.heard = this.on ? min(1, this.heard + fade) : max(0, this.heard - fade);
      out[i] = (size <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * tanh((size - 0.8) / 0.2))) * this.heard * this.heard;
    }
    for (let c = 1; c < channels.length; c++) channels[c].set(out);
    return true;
  }
}
registerProcessor('murmulu', Murmulu);
