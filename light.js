// Runs before the first paint, so the page never flashes bright at night.
// Like the app: dark from 19:00 to 6:00. It also follows a dark system. A choice made here lasts for the visit.
(function (root) {
  var ground = { bege: ["#fcf8f4", "#171622"], rosa: ["#fef8fa", "#191623"], azul: ["#f6fafe", "#131824"] };
  var saved = {}, hour = new Date().getHours();
  try { saved = JSON.parse(sessionStorage.getItem("look")) || {}; } catch (e) {}
  var look = {
    theme: ground[saved.theme] ? saved.theme : "bege",
    light: /^(day|night)$/.test(saved.light) ? saved.light : (hour >= 19 || hour < 6 || matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"),
    dim: saved.dim === true, // a veil over either one
    sounds: /^(noises|nature|cozy|music)$/.test(saved.sounds) ? saved.sounds : "all" // the category on show, kept from one language to another
  };
  function paint() {
    var night = look.light === "night";
    root.dataset.theme = look.theme;
    root.dataset.light = night ? "night" : "day";
    root.dataset.sounds = look.sounds;
    root.classList.toggle("dim", look.dim);
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.content = ground[look.theme][+night]; });
  }
  window.murmuluLook = {
    get: function () { return look; },
    set: function (change) {
      Object.assign(look, change);
      try { sessionStorage.setItem("look", JSON.stringify(look)); } catch (e) {}
      paint();
    }
  };
  paint();
})(document.documentElement);
