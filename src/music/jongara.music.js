// Battle theme: an original piece in the manner of Tsugaru Jongara Bushi.
// Tsugaru-jamisen in D (min'yo scale: D F G A C), 32 bars that loop:
//   0-4 opening strikes, 4-12 the theme, 12-20 the high register,
//   20-28 tremolo and string-crossing runs, 28-32 the theme returns and stops.
// Intensity: the shamisen alone, then taiko, then shakuhachi and the big drum.
import { note, rand, song, sound, stack } from "walzerjs";

// One string per bar, sixteen steps each; "~" leaves a bar empty.
const bars = (list) => `<${list.map((bar) => `[${bar}]`).join(" ")}>`;
const silent = (count) => Array(count).fill("~");

const theme = "d4 d4 a4 d4 c5 a4 g4 a4 d4 d4 a4 d4 f4 g4 a4 c5";

// Lead shamisen. Chords are the open strings struck together.
const melody = [
  // 0-4: slow strikes that gather speed, as a player tests the tuning
  "[d3,d4] _ _ _ ~ ~ ~ ~ [a3,d4] _ _ _ ~ ~ d4 ~",
  "[d3,a3] _ ~ ~ d4 ~ a3 ~ [d3,d4] _ ~ d4 a3 ~ d4 ~",
  "d4 ~ d4 a3 d4 ~ d4 a3 d4 d4 a3 d4 d4 a3 d4 a3",
  "d4 d4 a4 d4 c5 a4 g4 a4 d5 _ _ _ [d3,a3,d4] _ ~ ~",
  // 4-12: the theme
  theme,
  "d5 c5 a4 c5 a4 g4 f4 g4 a4 a4 d4 a4 g4 f4 d4 ~",
  "d4 d4 a4 d4 c5 a4 g4 a4 d4 d4 a4 d4 a4 c5 d5 f5",
  "g5 f5 d5 c5 d5 c5 a4 g4 a4 c5 a4 g4 a4 _ d4 ~",
  theme,
  "d5 d5 c5 d5 f5 d5 c5 a4 c5 c5 a4 c5 d5 c5 a4 g4",
  "a4 a4 g4 a4 c5 a4 g4 f4 g4 g4 f4 g4 a4 g4 f4 d4",
  "f4 g4 a4 c5 d5 c5 a4 g4 a4 _ a4 a4 d4 _ [d3,d4] ~",
  // 12-20: up the neck, then a long sequence falling back down
  "d5 d5 a5 d5 g5 f5 d5 f5 d5 d5 a5 d5 c6 a5 g5 a5",
  "d6 c6 a5 c6 a5 g5 f5 g5 a5 _ g5 f5 d5 _ d5 ~",
  "d5 d5 a5 d5 g5 f5 d5 f5 g5 g5 a5 g5 c6 a5 g5 f5",
  "g5 f5 d5 c5 d5 c5 a4 c5 d5 _ d5 d5 d5 _ ~ ~",
  "a5 a5 g5 a5 c6 a5 g5 f5 g5 g5 f5 g5 a5 g5 f5 d5",
  "f5 f5 d5 f5 g5 f5 d5 c5 d5 d5 c5 d5 f5 d5 c5 a4",
  "c5 c5 a4 c5 d5 c5 a4 g4 a4 a4 g4 a4 c5 a4 g4 f4",
  "g4 a4 g4 f4 d4 f4 g4 a4 d4 _ [d3,d4] _ [d3,a3,d4] _ ~ ~",
  // 20-24: tremolo, every note struck twice
  "d5*2 d5*2 d5*2 d5*2 c5*2 c5*2 d5*2 d5*2 f5*2 f5*2 d5*2 d5*2 c5*2 c5*2 a4*2 a4*2",
  "c5*2 c5*2 a4*2 a4*2 g4*2 g4*2 a4*2 a4*2 c5*2 c5*2 d5*2 d5*2 a4 _ d4 ~",
  "g5*2 g5*2 g5*2 g5*2 f5*2 f5*2 g5*2 g5*2 a5*2 a5*2 g5*2 g5*2 f5*2 f5*2 d5*2 d5*2",
  "f5*2 f5*2 d5*2 d5*2 c5*2 c5*2 d5*2 d5*2 f5 d5 c5 a4 d5 _ ~ ~",
  // 24-28: crossing the strings over the open low D
  "d4 a4 d5 a4 d4 a4 d5 a4 d4 a4 c5 a4 d4 a4 c5 a4",
  "d4 g4 d5 g4 d4 g4 d5 g4 d4 a4 f5 a4 d4 a4 d5 a4",
  "d4 a4 d5 a4 f5 d5 c5 a4 d4 a4 d5 a4 g5 f5 d5 c5",
  "d5 c5 a4 g4 a4 g4 f4 d4 f4 d4 c4 d4 [d3,d4] _ _ _",
  // 28-32: the theme once more, then three strikes and silence before the loop
  theme,
  "d5 c5 a4 c5 d5 f5 g5 f5 d5 c5 a4 g4 a4 c5 d5 ~",
  "a5 g5 f5 d5 c5 d5 c5 a4 g4 a4 g4 f4 d4 f4 d4 c4",
  "d4 ~ d4 ~ [d3,a3,d4] _ _ _ ~ ~ ~ ~ ~ ~ ~ ~",
];

// A plucked envelope, the strong-weak bounce of the plectrum, and loose timing.
const pluck = (part, key) => part.sound("gm_shamisen").adsr(.001, .22, .25, .07)
  .accent("1 .55 .8 .6 .92 .55 .78 .62").humanize(.12)
  .swing(.1, 8).nudge(rand.seed(key).range(0, .006));

const shamisen = pluck(note(bars(melody)), 1).hpf(140).gain(1.7).pan(.46).room(.14);

// The low open string, struck between the melody notes to drive it forward.
const push = "d3 ~ ~ d3 ~ ~ d3 ~ d3 ~ ~ d3 ~ ~ d3 ~";
const gallop = "d3 ~ d3 d3 ~ d3 d3 ~ d3 ~ d3 d3 ~ d3 d3 ~";
const drone = pluck(note(bars([
  ...silent(4), ...Array(8).fill(push), ...Array(7).fill(gallop), "~",
  ...Array(4).fill(push), ...Array(3).fill("~"), "d3 ~ ~ d3 ~ ~ d3 ~ d3 ~ ~ ~ ~ ~ ~ ~",
  ...Array(3).fill(push), "~",
])), 2).lpf(2600).gain(1.1).pan(.54).room(.14);

// The plectrum cracking against the skin on the strong strokes.
const crack = sound(bars([
  ...silent(4),
  ...Array(16).fill("rim ~ ~ ~ rim ~ ~ ~ rim ~ ~ ~ rim ~ rim ~"),
  ...Array(4).fill("rim ~ rim ~ rim ~ rim ~ rim ~ rim ~ rim ~ rim ~"),
  ...Array(3).fill("rim ~ ~ ~ rim ~ ~ ~ rim ~ ~ ~ rim ~ ~ ~"), "~",
  ...Array(3).fill("rim ~ ~ ~ rim ~ ~ ~ rim ~ ~ ~ rim ~ rim ~"), "rim ~ rim ~ rim ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~",
])).hpf(900).lpf(6000).gain(.32).pan(.46).humanize(.2);

// Taiko: a festival pattern, fills at the ends of sections.
const beat = "d2 ~ ~ d2 ~ ~ d2 ~ ~ ~ d2 ~ d2 ~ ~ ~";
const drive = "d2 ~ d2 ~ ~ d2 ~ d2 d2 ~ d2 ~ ~ d2 d2 ~";
const fill = "d2 ~ d2 d2 ~ d2 d2 ~ d2 d2 d2 d2 d2*2 d2*2 d2*2 d2*2";
const taiko = note(bars([
  "~", "~", "d2 ~ ~ ~ ~ ~ ~ ~ d2 ~ ~ ~ d2 ~ d2 ~", fill,
  ...Array(7).fill(beat), fill,
  ...Array(7).fill(drive), fill,
  ...Array(3).fill(drive), fill, ...Array(3).fill(beat), fill,
  ...Array(3).fill(drive), "d2 ~ d2 ~ d2 _ _ _ ~ ~ ~ ~ ~ ~ ~ ~",
])).sound("gm_taiko_drum").accent("1 .6 .8 .6 .9 .6 .8 .65").humanize(.15)
  .gain(.55).pan(.5).room(.22);

// The small high drum ticking on the off-beats.
const rimshots = sound("~ ~ rim ~ ~ ~ rim rim ~ ~ rim ~ ~ rim rim ~")
  .speed(1.5).hpf(1500).gain(.16).pan(.62).humanize(.25).during("4-31");

// Shakuhachi: long breaths over the high section and the return.
const flute = stack(
  note("<a5 [a5@3 c6] d6 [c6@3 a5] g5 [f5@3 g5] a5 [d5@3 ~]>").during("12-20"),
  note("<d5 [f5@3 g5] a5 [d5@2 ~@2]>").during("28-32"),
).sound("gm_shakuhachi").adsr(.09, .3, .8, .35).gate(.95).vib(5.2, .18)
  .lpf(4200).gain(.34).pan(.38).room(.4);

// The great drum marking each section.
const odaiko = sound("<bassDrum ~ ~ ~>").gain(.36).room(.3).during("4-32");

export default song(
  {
    title: "Jongara battle", bpm: 138, bars: 32, seed: 7,
    master: { gain: 2, ceiling: -1, compressor: { threshold: -14, ratio: 2, attack: .01, release: .15 } },
  },
  { shamisen, drone, crack, 0.4: { taiko, rimshots }, 0.7: { flute, odaiko } },
);
