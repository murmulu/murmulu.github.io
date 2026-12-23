// The landing page's working pieces: sounds, sleep log, light and themes.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
let T = JSON.parse($("#texts").textContent);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* Sound: up to two at once; a third replaces the one that has been on the longest, and a song replaces the other song. */
const LIMIT = 65;
const pads = Object.fromEntries($$(".pad").map(p => [p.dataset.sound, p]));
const player = $(".player"), volume = $("#volume");
let mix = [], playing = false, engine, opening, rest;

const loudness = () => (volume.value / LIMIT) ** 1.5;
async function open() {
  if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: heard with the silent switch on
  const context = new AudioContext();
  await context.audioWorklet.addModule("/assets/synth.js" + new URL(import.meta.url).search);
  const node = new AudioWorkletNode(context, "murmulu", { numberOfInputs: 0, outputChannelCount: [2] });
  const gain = new GainNode(context, { gain: loudness() });
  node.connect(gain).connect(context.destination);
  return (engine = { context, node, gain });
}
async function hear() {
  clearTimeout(rest);
  if (!engine && !playing) return;
  try {
    const { context, node, gain } = engine || (await (opening ||= open()));
    if (playing) context.resume();
    node.port.postMessage({ mix, on: playing }); // the worklet fades in and out over five seconds
    gain.gain.setTargetAtTime(loudness(), context.currentTime, 0.05);
    clearTimeout(rest);
    if (!playing) rest = setTimeout(() => context.suspend(), 5500);
  } catch {
    playing = false;
    opening = null;
    showSound(T.unsupported);
  }
}
function setSound(next, on) {
  // The button keeps its size when its label gets shorter, so the page does not jump.
  const { style, offsetWidth, offsetHeight } = $(".listen");
  if (!style.minHeight) Object.assign(style, { minWidth: `min(100%, ${offsetWidth}px)`, minHeight: offsetHeight + "px" });
  if (next.length) mix = next;
  playing = on && next.length > 0;
  if (!next.length) mix = [];
  showSound();
  hear();
}
function showSound(problem) {
  const names = mix.map(id => pads[id].dataset.name).join(" + ");
  for (const [id, pad] of Object.entries(pads)) {
    const on = mix.includes(id);
    pad.setAttribute("aria-pressed", on);
    $("small", pad).textContent = on ? (playing ? T.playing : T.paused) : "";
  }
  if (mix.length) player.hidden = false;
  else player.hidden = true;
  document.body.classList.toggle("has-player", mix.length > 0);
  $$("[data-mix]").forEach(el => (el.textContent = names || el.dataset.mix));
  $$("[data-sound-state]").forEach(el => (el.textContent = problem || (playing ? T.playing : mix.length ? T.paused : T.stopped)));
  $$("[data-toggle]").forEach(b => {
    const label = playing ? T.pause : b.matches(".listen") && !mix.length ? T.listen : T.play;
    $("use", b).setAttribute("href", playing ? "#i-pause" : "#i-play");
    const text = $("span", b);
    if (text) text.textContent = label;
    else b.setAttribute("aria-label", label);
  });
}
for (const [id, pad] of Object.entries(pads)) pad.addEventListener("click", () => {
  if (mix.includes(id)) setSound(playing ? mix.filter(m => m !== id) : mix, true);
  else setSound([...(playing ? mix : []).filter(m => !("music" in pad.dataset && "music" in pads[m].dataset)), id].slice(-2), true);
});
const kinds = $$("[data-show]");
function showKind(behavior) { // style.css hides the other pads
  const { sounds } = murmuluLook.get(), chip = kinds.find(k => k.dataset.show === sounds), row = chip.parentElement;
  kinds.forEach(k => k.setAttribute("aria-pressed", k === chip));
  // The one touched comes to the middle, bringing its neighbours into sight.
  row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior });
}
kinds.forEach(chip => chip.addEventListener("click", () => {
  murmuluLook.set({ sounds: chip.dataset.show });
  showKind(calm.matches ? "auto" : "smooth");
}));
showKind("auto");

$$("[data-toggle]").forEach(b => b.addEventListener("click", () => setSound(mix.length ? mix : ["rain", "lullaby"], !playing)));
function showVolume() {
  const limited = +volume.value >= LIMIT;
  if (limited) volume.value = LIMIT;
  volume.style.setProperty("--at", volume.value + "%");
  $("#volume-value").textContent = limited ? T.limit : volume.value + "%";
}
volume.addEventListener("input", () => { showVolume(); hear(); });

/* Sleep: counts on its own, whatever the sound does. Ending it also stops the sound, as in the app. */
// The example starts awake for 1h 20m, with 12h of sleep today.
let since = null, wokeAt = Date.now() - 80 * 60000, slept = 720 * 60, lastTap = 0;
const two = n => String(n).padStart(2, "0");
const clock = d => two(d.getHours()) + ":" + two(d.getMinutes());
const elapsed = () => Math.floor((Date.now() - since) / 1000);
const length = s => (s >= 3600 ? Math.floor(s / 3600) + "h " + two(Math.floor((s / 60) % 60)) : Math.floor(s / 60)) + "m";
const stopwatch = s => [s / 3600, (s / 60) % 60, s % 60].map(n => two(Math.floor(n))).join(":");
function showSleep() {
  const on = since !== null, time = on ? stopwatch(elapsed()) : "";
  $(".now .status use").setAttribute("href", on ? "#i-moon" : "#i-sun");
  $("#sleep-status").textContent = on ? T.asleep : T.awake;
  $("#sleep-time").textContent = on ? time : length((Date.now() - wokeAt) / 1000);
  $("#today").textContent = T.today + ": " + length(slept + (on ? elapsed() : 0));
  $("#widget-sleep").textContent = on ? T.asleep + " " + time : T.noSleep;
}
function toggleSleep() {
  if (Date.now() - lastTap < 1000) return; // a double tap must not undo itself
  lastTap = Date.now();
  if (since === null) {
    since = Date.now();
  } else {
    const s = elapsed(), row = $("#record").content.cloneNode(true);
    $("small", row).textContent = clock(new Date(since)) + " – " + clock(new Date());
    $("b:last-child", row).textContent = s < 60 ? s + "s" : length(s);
    $$(".records .yours").forEach(old => old.remove());
    $(".records").prepend(row);
    slept += s;
    wokeAt = Date.now();
    since = null;
    if (playing) setSound(mix, false);
  }
  showSleepButtons();
  showSleep();
}
function showSleepButtons() {
  $$("[data-sleep]").forEach(b => {
    $("span", b).textContent = since === null ? T.startSleep : T.endSleep;
    $("use", b).setAttribute("href", since === null ? "#i-sleep" : "#i-stop");
  });
  $(".panel").classList.toggle("asleep", since !== null);
}
$$("[data-sleep]").forEach(b => b.addEventListener("click", toggleSleep));
setInterval(showSleep, 1000);

/* Light and themes act on the whole page. */
function showLook() {
  const { theme, light, dim } = murmuluLook.get();
  $$("[data-set-theme]").forEach(b => b.setAttribute("aria-pressed", b.dataset.setTheme === theme));
  $$("[data-set-light]").forEach(b => b.setAttribute("aria-pressed", b.dataset.setLight === light));
  $$("[data-dim]").forEach(b => {
    b.setAttribute("aria-checked", dim);
    $("use", b).setAttribute("href", dim ? "#i-dimmed" : "#i-dim");
  });
  const quick = $("#quick-light");
  quick.setAttribute("aria-label", light === "day" ? T.toNight : T.toDay);
  $("use", quick).setAttribute("href", light === "day" ? "#i-night" : "#i-day");
}
function setLook(change) {
  const apply = () => { murmuluLook.set(change); showLook(); };
  if (document.startViewTransition && !calm.matches) document.startViewTransition(apply);
  else apply();
}
$$("[data-set-theme]").forEach(b => b.addEventListener("click", () => setLook({ theme: b.dataset.setTheme })));
$$("[data-set-light]").forEach(b => b.addEventListener("click", () => setLook({ light: b.dataset.setLight })));
$$("[data-dim]").forEach(b => b.addEventListener("click", () => { murmuluLook.set({ dim: !murmuluLook.get().dim }); showLook(); })); // the veil has its own fade
$("#quick-light").addEventListener("click", () => setLook({ light: murmuluLook.get().light === "day" ? "night" : "day" }));
showLook();

/*
 * Another language changes the words in place, so the sound and the sleep go on. The three pages come from one
 * template, so their elements match one by one. Anything unexpected opens the other page as a plain link does.
 */
const WORDS = ["lang", "href", "aria-label", "aria-current", "data-name", "data-mix"];
function translate(here, there) {
  if (here.localName === "svg") return;
  for (const name of here.attributes ? WORDS : []) {
    if (there.hasAttribute(name)) here.setAttribute(name, there.getAttribute(name));
    else here.removeAttribute(name);
  }
  if (here.localName === "template") return translate(here.content, there.content);
  const mine = [...here.children].filter(el => !el.matches(".records .yours")), theirs = [...there.children];
  if (mine.length !== theirs.length) throw new Error("the pages differ");
  if (!mine.length) return void (here.textContent = there.textContent);
  const words = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE && n.data.trim());
  const said = words(there);
  words(here).forEach((text, i) => (text.data = said[i].data));
  mine.forEach((el, i) => translate(el, theirs[i]));
}
let shown = location.pathname, wanted;
async function speak(url, remember) {
  wanted = url;
  try {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(answer.status);
    const page = new DOMParser().parseFromString(await answer.text(), "text/html");
    if (wanted !== url) return; // another language was chosen meanwhile
    const script = 'script[src^="/app.js"]';
    if ($(script, page).getAttribute("src") !== $(script).getAttribute("src")) throw new Error("a newer version");
    translate(document.body, page.body);
    document.documentElement.lang = page.documentElement.lang;
    document.title = page.title;
    const head = 'meta[name="description"],meta[property^="og:"],link[rel="canonical"],script[type="application/ld+json"]', theirs = $$(head, page.head);
    $$(head, document.head).forEach((el, i) => el.replaceWith(theirs[i]));
    if (remember) history.pushState(null, "", url);
    shown = new URL(url).pathname;
    try { sessionStorage.setItem("language", "chosen"); } catch {} // so that a reload does not go back to the browser's language
  } catch (problem) {
    console.warn(problem);
    location.assign(url);
    return;
  }
  wanted = null;
  T = JSON.parse($("#texts").textContent);
  const yours = $(".records .yours b");
  if (yours) yours.textContent = $("b", $("#record").content).textContent;
  $(".listen").removeAttribute("style"); // the size was the other language's
  showSound();
  showVolume();
  showSleep();
  showSleepButtons();
  showLook();
  showKind("auto");
}
$$(".langs a").forEach(a => a.addEventListener("click", e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (a.href !== (wanted || new URL(shown, location).href)) speak(a.href, new URL(a.href).pathname !== shown);
}));
addEventListener("popstate", () => { if (location.pathname !== shown) speak(location.href, false); });
