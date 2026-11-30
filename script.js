// Roadkill Generator: everything the page does, in plain functions.

var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Saved choices (colour, trim, booking) so the page remembers you.
function load(key, fallback) {
  try {
    var value = localStorage.getItem("rng-" + key);
    return value === null ? fallback : JSON.parse(value);
  } catch (e) {
    return fallback;
  }
}
function save(key, value) {
  try { localStorage.setItem("rng-" + key, JSON.stringify(value)); } catch (e) {}
}


/* ---------- 1. The car: colour, spin, loading ---------- */

// Paint colours are linear RGB for the 3D model, plus how shiny each paint is.
// "css" is the same paint as a screen colour, used for the name behind the car.
var paints = {
  green: { name: "Matte Fighter Green", rgb: [0.024, 0.030, 0.007], roughness: 0.6, css: "#3b4421" },
  white: { name: "Ivory White", rgb: [0.78, 0.74, 0.64], roughness: 0.28, css: "#f3eee2" },
  black: { name: "Elegant Black", rgb: [0.006, 0.006, 0.007], roughness: 0.22, css: "#121314" },
  grey:  { name: "Moonlight Grey", rgb: [0.24, 0.26, 0.28], roughness: 0.3, css: "#8a8f94" }
};

var car = document.getElementById("car");

// Always draw the car at the screen's full sharpness, instead of letting the viewer
// drop the resolution to save work.
customElements.whenDefined("model-viewer").then(function () {
  customElements.get("model-viewer").minimumRenderScale = 1;
});
var currentPaint = load("paint", "green");

function paintCar(key) {
  var paint = paints[key];
  if (!paint) return;
  currentPaint = key;
  save("paint", key);
  document.getElementById("paint-name").textContent = paint.name;
  document.getElementById("choice-paint").textContent = paint.name;
  document.querySelector('input[name="paint"][value="' + key + '"]').checked = true;

  // The name behind the car and the side view in the specs take the same paint.
  var title = document.querySelector(".hero-title");
  title.style.setProperty("--paint", paint.css);
  title.classList.toggle("is-light", key === "white");
  document.getElementById("side-view").src = "assets/side-" + key + ".webp";

  // Matte Fighter Green only comes on the GE.
  if (key === "green") pickTrim("GE");

  if (!car.model) return; // the model will be painted when it finishes loading
  var material = car.model.materials.find(function (m) { return m.name === "Paint"; });
  material.pbrMetallicRoughness.setBaseColorFactor(paint.rgb.concat(1));
  material.pbrMetallicRoughness.setRoughnessFactor(paint.roughness);
}

document.querySelectorAll('input[name="paint"]').forEach(function (input) {
  input.addEventListener("change", function () { paintCar(input.value); });
});

car.addEventListener("progress", function (event) {
  document.getElementById("loading-pct").textContent = Math.round(event.detail.totalProgress * 100) + "%";
});

// Narrow screens need the camera further back so the whole car fits across.
function cameraDistance() {
  return window.innerWidth < 700 ? "10.5m" : "7.8m";
}
car.cameraOrbit = "90deg 80deg " + cameraDistance();
// The camera stays the same distance away and never goes below the car.
car.minCameraOrbit = "auto 15deg " + cameraDistance();
car.maxCameraOrbit = "auto 86deg " + cameraDistance();

car.addEventListener("load", function () {
  document.getElementById("loading").classList.add("done");
  paintCar(currentPaint);
  // The entrance: the car is first seen side-on, then swings round to a three-quarter view.
  if (reduceMotion) {
    car.cameraOrbit = "35deg 76deg " + cameraDistance();
    car.jumpCameraToGoal();
  } else {
    car.interpolationDecay = 140;
    setTimeout(function () { car.cameraOrbit = "35deg 76deg " + cameraDistance(); }, 300);
    setTimeout(function () { car.interpolationDecay = 50; }, 2500);
  }
});

// The spin button pauses and resumes the slow auto-spin.
var spinToggle = document.getElementById("spin-toggle");

function setAutoSpin(on) {
  car.autoRotate = on;
  spinToggle.setAttribute("aria-pressed", on ? "true" : "false");
  spinToggle.textContent = on ? "Pause spin" : "Play spin";
}

spinToggle.addEventListener("click", function () { setAutoSpin(!car.autoRotate); });

if (reduceMotion) setAutoSpin(false);

// Stop spinning when the car is off screen or the tab is hidden; resume if it was spinning.
var wantsSpin = !reduceMotion;
spinToggle.addEventListener("click", function () { wantsSpin = car.autoRotate; });
new IntersectionObserver(function (entries) {
  car.autoRotate = entries[0].isIntersecting && wantsSpin;
}).observe(car);


/* ---------- 2. Specs: the speedometer and the real-time 0-100 run ---------- */

// Draw the speedometer: a 270-degree dial from 0 to 220 km/h.
function speedoAngle(kmh) {
  return -135 + (kmh / 220) * 270;
}

(function drawSpeedo() {
  var svg = "";
  for (var kmh = 0; kmh <= 220; kmh += 10) {
    var a = (speedoAngle(kmh) - 90) * Math.PI / 180;
    var major = kmh % 20 === 0;
    var r1 = major ? 78 : 84;
    svg += '<line x1="' + (120 + r1 * Math.cos(a)).toFixed(1) + '" y1="' + (110 + r1 * Math.sin(a)).toFixed(1) +
      '" x2="' + (120 + 92 * Math.cos(a)).toFixed(1) + '" y2="' + (110 + 92 * Math.sin(a)).toFixed(1) +
      '" class="' + (major ? "tick major" : "tick") + (kmh > 200 ? " over" : "") + '"/>';
    if (major && kmh % 40 === 0) {
      svg += '<text x="' + (120 + 64 * Math.cos(a)).toFixed(1) + '" y="' + (114 + 64 * Math.sin(a)).toFixed(1) + '">' + kmh + "</text>";
    }
  }
  svg += '<g class="needle" id="needle"><line x1="120" y1="110" x2="120" y2="54"/></g><circle cx="120" cy="110" r="7" class="hub"/>';
  document.getElementById("speedo").innerHTML = svg;
})();

var needle = document.getElementById("needle");
needle.style.transform = "rotate(" + speedoAngle(reduceMotion ? 200 : 0) + "deg)";

// 0 to 100 km/h, played back at real speed: 8.7 seconds.
var launchFill = document.getElementById("launch-fill");
var launchTime = document.getElementById("launch-time");
var launchRun = 0;

function runLaunch() {
  if (reduceMotion) {
    launchFill.style.transform = "scaleX(1)";
    launchTime.textContent = "8.7";
    return;
  }
  var run = ++launchRun;
  var start = null;
  function step(time) {
    if (run !== launchRun) return; // a newer run took over
    if (start === null) start = time;
    var seconds = Math.min((time - start) / 1000, 8.7);
    var t = seconds / 8.7;
    // Speed builds quickly then tails off, like a real launch.
    launchFill.style.transform = "scaleX(" + (1 - Math.pow(1 - t, 1.8)).toFixed(4) + ")";
    launchTime.textContent = seconds.toFixed(1);
    if (seconds < 8.7) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

document.getElementById("launch-btn").addEventListener("click", runLaunch);

var specsSeen = new IntersectionObserver(function (entries) {
  if (!entries[0].isIntersecting) return;
  needle.style.transform = "rotate(" + speedoAngle(200) + "deg)";
  runLaunch();
  specsSeen.disconnect();
}, { threshold: 0.4 });
specsSeen.observe(document.querySelector(".gauges"));


/* ---------- 3. Fuel: how long one tank lasts, drawn over the next 30 days ---------- */

var TANK_LITRES = 47;
var PUMP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M15 9h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3M7 7h5v4H7z"/></svg>';

function money(n) {
  return "$" + n.toFixed(2);
}

function drawMonth(kmPerDay, range) {
  var strip = document.getElementById("month-strip");
  if (strip.children.length === 0) {
    for (var d = 1; d <= 30; d++) {
      var li = document.createElement("li");
      li.style.setProperty("--i", d);
      strip.appendChild(li);
    }
  }
  var kmLeft = range;
  var tank = 1;
  var fills = 0;
  for (var day = 1; day <= 30; day++) {
    var refill = kmLeft < kmPerDay;
    if (refill) { tank++; fills++; kmLeft = range; }
    kmLeft -= kmPerDay;
    var cell = strip.children[day - 1];
    cell.className = "tank-" + (tank % 2 ? "a" : "b") + (refill ? " fill" : "");
    cell.innerHTML = (refill ? PUMP_ICON : "") + "<span>" + day + "</span>";
  }
  document.getElementById("month-key").textContent = fills === 0
    ? "No fill-up needed this month: one tank covers all 30 days."
    : "Each colour is one tank. The pump marks a fill-up: " + fills + (fills === 1 ? " this month." : " times this month.");
}

function updateFuel() {
  var kmPerDay = parseFloat(document.getElementById("km").value);
  var kmPerLitre = parseFloat(document.querySelector('input[name="road"]:checked').value);
  var pricePerLitre = parseFloat(document.getElementById("price-l").value) || 0;

  var range = TANK_LITRES * kmPerLitre;
  var days = Math.floor(range / kmPerDay);
  var monthly = (kmPerDay * 30 / kmPerLitre) * pricePerLitre;

  document.getElementById("km-out").textContent = kmPerDay;
  document.getElementById("days").textContent = days;
  document.getElementById("range-km").textContent = Math.round(range) + " km";
  document.getElementById("tank-cost").textContent = money(TANK_LITRES * pricePerLitre);
  document.getElementById("month-cost").textContent = "$" + Math.round(monthly);
  drawMonth(kmPerDay, range);
  save("fuel", { km: kmPerDay, road: kmPerLitre });
}

var savedFuel = load("fuel", null);
if (savedFuel) {
  document.getElementById("km").value = savedFuel.km;
  var savedRoad = document.querySelector('input[name="road"][value="' + savedFuel.road + '"]');
  if (savedRoad) savedRoad.checked = true;
}
document.getElementById("fuel-form").addEventListener("input", updateFuel);
updateFuel();


/* ---------- 5. Trim, extras and the running total ---------- */

var TRIM_PRICES = { GS: 25500, GE: 29650 };

// Dealer-fitted extras (this dealership's own prices).
var ADDONS = [
  { id: "tint", name: "Ceramic window tint, all round", note: "Keeps the cabin cooler in the Phnom Penh sun", price: 320 },
  { id: "dashcam", name: "Front and rear dash cam", note: "Records every drive, parked or moving", price: 190 },
  { id: "ppf", name: "Paint protection film, front end", note: "Bonnet, bumper and mirrors, against stone chips", price: 850 },
  { id: "coating", name: "Ceramic paint coating", note: "Easier washing after the rainy season", price: 480 },
  { id: "mats", name: "Tailored floor mats and boot liner", note: "Rubber, cut for the Empow", price: 110 },
  { id: "service", name: "3-year service plan", note: "Every scheduled service, parts and labour", price: 1150 },
  { id: "warranty", name: "2 more years of warranty", note: "On top of the factory warranty", price: 790 }
];

var chosenAddons = load("addons", []);
var currentTrim = "GS";

function dollars(n) {
  return "$" + n.toLocaleString("en-US");
}

// Draw the extras as checkboxes.
document.getElementById("addon-list").innerHTML = ADDONS.map(function (a) {
  return '<label class="addon"><input type="checkbox" value="' + a.id + '">' +
    '<span class="addon-text"><span class="addon-name">' + a.name + '</span><span class="addon-note">' + a.note + "</span></span>" +
    '<span class="addon-price">+' + dollars(a.price) + "</span></label>";
}).join("");

document.querySelectorAll(".addon input").forEach(function (box) {
  box.checked = chosenAddons.indexOf(box.value) !== -1;
  box.addEventListener("change", function () {
    chosenAddons = Array.prototype.map.call(document.querySelectorAll(".addon input:checked"), function (b) { return b.value; });
    save("addons", chosenAddons);
    updateTotal();
  });
});

var shownTotal = TRIM_PRICES.GS;

function updateTotal() {
  var total = TRIM_PRICES[currentTrim];
  ADDONS.forEach(function (a) { if (chosenAddons.indexOf(a.id) !== -1) total += a.price; });

  var extras = chosenAddons.length;
  document.getElementById("total-sum").textContent = "Empow " + currentTrim + ", " +
    (extras === 0 ? "no extras" : extras === 1 ? "1 extra" : extras + " extras");
  document.getElementById("choice-total").textContent = dollars(total);

  // The total rolls up or down to its new value.
  var el = document.getElementById("total-price");
  var from = shownTotal;
  shownTotal = total;
  if (reduceMotion) { el.textContent = dollars(total); return; }
  var start = null;
  function step(time) {
    if (start === null) start = time;
    var t = Math.min((time - start) / 450, 1);
    var eased = 1 - Math.pow(1 - t, 3);
    el.textContent = dollars(Math.round(from + (total - from) * eased));
    if (t < 1 && shownTotal === total) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function pickTrim(trim) {
  currentTrim = trim;
  document.querySelector('input[name="trim"][value="' + trim + '"]').checked = true;
  document.getElementById("choice-trim").textContent = "Empow " + trim;
  save("trim", trim);
  updateTotal();
}

document.querySelectorAll('input[name="trim"]').forEach(function (input) {
  input.addEventListener("change", function () {
    // The stock GS doesn't come in matte green, so swap to white if needed.
    if (input.value === "GS" && currentPaint === "green") paintCar("white");
    pickTrim(input.value);
  });
});

pickTrim(load("trim", "GS"));
paintCar(currentPaint);


/* ---------- 6. Showroom hours and test-drive booking ---------- */

// Hours in Phnom Penh time. Sunday is 0.
var HOURS = { 0: [9, 16], 1: [8, 18], 2: [8, 18], 3: [8, 18], 4: [8, 18], 5: [8, 18], 6: [8, 18] };

function phnomPenhNow() {
  // Phnom Penh is UTC+7 all year.
  var now = new Date();
  return new Date(now.getTime() + now.getTimezoneOffset() * 60000 + 7 * 3600000);
}

function showOpenNow() {
  var now = phnomPenhNow();
  var hours = HOURS[now.getDay()];
  var hour = now.getHours() + now.getMinutes() / 60;
  var el = document.getElementById("open-now");
  var clock = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (hour >= hours[0] && hour < hours[1]) {
    el.classList.add("is-open");
    el.textContent = "Open now in Phnom Penh (" + clock + "), until " + hours[1] + ":00 today";
  } else {
    el.classList.remove("is-open");
    var opensTomorrow = HOURS[(now.getDay() + 1) % 7][0];
    el.textContent = hour < hours[0]
      ? "Closed now (" + clock + " in Phnom Penh). Opens at " + hours[0] + ":00 today"
      : "Closed now (" + clock + " in Phnom Penh). Opens at " + opensTomorrow + ":00 tomorrow";
  }
}
showOpenNow();
setInterval(showOpenNow, 60000);

var dayInput = document.getElementById("day");
var timeSelect = document.getElementById("time");

function isoDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// Test drives start tomorrow at the earliest and up to four weeks ahead.
var tomorrow = phnomPenhNow();
tomorrow.setDate(tomorrow.getDate() + 1);
var lastDay = phnomPenhNow();
lastDay.setDate(lastDay.getDate() + 28);
dayInput.min = isoDate(tomorrow);
dayInput.max = isoDate(lastDay);
dayInput.value = isoDate(tomorrow);

function fillTimes() {
  var parts = dayInput.value.split("-");
  var day = parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]).getDay() : 1;
  var hours = HOURS[day];
  var previous = timeSelect.value;
  timeSelect.innerHTML = "";
  for (var h = hours[0]; h < hours[1] - 1; h++) {
    var option = document.createElement("option");
    option.value = h + ":00";
    option.textContent = h + ":00";
    timeSelect.appendChild(option);
  }
  timeSelect.value = previous && timeSelect.querySelector('option[value="' + previous + '"]') ? previous : "10:00";
}
dayInput.addEventListener("change", fillTimes);
fillTimes();

function setError(id, message) {
  var input = document.getElementById(id);
  document.getElementById(id + "-err").textContent = message;
  if (message) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
  return !message;
}

function checkName() {
  return setError("name", document.getElementById("name").value.trim() ? "" : "Tell us your name so we know who to expect.");
}
function checkPhone() {
  var digits = document.getElementById("phone").value.replace(/\D/g, "");
  return setError("phone", digits.length >= 8 ? "" : "Add a phone number with at least 8 digits, like 012 345 678.");
}
function checkDay() {
  var v = dayInput.value;
  return setError("day", v && v >= dayInput.min && v <= dayInput.max ? "" : "Pick a day between tomorrow and four weeks from now.");
}

// Check each field when you leave it, not while you type.
document.getElementById("name").addEventListener("blur", checkName);
document.getElementById("phone").addEventListener("blur", checkPhone);
dayInput.addEventListener("blur", checkDay);

var form = document.getElementById("book-form");
var booked = document.getElementById("booked");
var bookBtn = document.getElementById("book-btn");

function niceDay(iso) {
  var p = iso.split("-");
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

function showBooking(b) {
  booked.innerHTML = "";
  var line = document.createElement("p");
  line.textContent = "Booked, " + b.name + ": " + niceDay(b.day) + " at " + b.time + " in the " + b.trim + ", " + b.paint + (b.total ? " (" + b.total + " as specced)" : "") + ".";
  var note = document.createElement("p");
  note.className = "note";
  note.textContent = "This is a demo dealership, so nothing was sent. Your booking is saved on this device only.";
  var cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "btn";
  cancel.textContent = "Cancel booking";
  cancel.addEventListener("click", function () {
    save("booking", null);
    booked.innerHTML = "";
    bookBtn.focus();
  });
  booked.append(line, note, cancel);
}

form.addEventListener("submit", function (event) {
  event.preventDefault();
  var ok = [checkName(), checkPhone(), checkDay()];
  if (ok.indexOf(false) !== -1) {
    form.querySelector('[aria-invalid="true"]').focus();
    return;
  }
  bookBtn.setAttribute("aria-busy", "true");
  bookBtn.textContent = "Booking…";
  setTimeout(function () {
    var booking = {
      name: document.getElementById("name").value.trim(),
      phone: document.getElementById("phone").value.trim(),
      day: dayInput.value,
      time: timeSelect.value,
      trim: document.getElementById("choice-trim").textContent,
      paint: paints[currentPaint].name,
      total: document.getElementById("choice-total").textContent
    };
    save("booking", booking);
    showBooking(booking);
    bookBtn.removeAttribute("aria-busy");
    bookBtn.textContent = "Book my test drive";
    booked.focus();
  }, 500);
});

// Keep what you typed if you reload, and show a booking you already made.
["name", "phone"].forEach(function (id) {
  var input = document.getElementById(id);
  input.value = load("draft-" + id, "");
  input.addEventListener("input", function () { save("draft-" + id, input.value); });
});
var existing = load("booking", null);
if (existing) showBooking(existing);


/* ---------- Music: one dial. Press to play or stop, turn to set the volume ---------- */

var dial = document.getElementById("dial");
var dialNotch = document.getElementById("dial-notch");
var dialMeter = document.getElementById("dial-meter");
var dialFill = document.getElementById("dial-fill");
var dialStatus = document.getElementById("dial-status");
var musicOn = false;
var musicVolume = load("volume", 0.3); // 0 to 1
var audio = null; // { ctx, gain }
var meterTimer = null;

function startAudio() {
  var ctx = new (window.AudioContext || window.webkitAudioContext)();
  var gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  audio = { ctx: ctx, gain: gain };
  return fetch("assets/lofi.mp3")
    .then(function (response) { return response.arrayBuffer(); })
    .then(function (data) { return ctx.decodeAudioData(data); })
    .then(function (buffer) {
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true; // a buffer loops without a gap
      source.connect(gain);
      source.start();
    });
}

function setMusic(on) {
  musicOn = on;
  dial.setAttribute("aria-pressed", on ? "true" : "false");
  if (!audio) return;
  var now = audio.ctx.currentTime;
  audio.gain.gain.cancelScheduledValues(now);
  if (on) {
    audio.ctx.resume();
    audio.gain.gain.setTargetAtTime(musicVolume, now, 0.2); // about 600 ms fade in
  } else {
    audio.gain.gain.setTargetAtTime(0, now, 0.1); // about 300 ms fade out
  }
}

// Turn the notch to match the volume: -135deg is silent, +135deg is full.
function showVolume() {
  dialNotch.style.setProperty("--turn", (-135 + musicVolume * 270) + "deg");
  dialFill.style.width = Math.round(musicVolume * 100) + "%";
}

function setVolume(v) {
  musicVolume = Math.min(1, Math.max(0, v));
  showVolume();
  save("volume", musicVolume);
  if (audio && musicOn) audio.gain.gain.setTargetAtTime(musicVolume, audio.ctx.currentTime, 0.05);
  // Show the volume bar while turning; it hides a moment after you stop.
  dialMeter.classList.add("show");
  clearTimeout(meterTimer);
  if (!turn) hideMeterSoon();
}

function hideMeterSoon() {
  clearTimeout(meterTimer);
  meterTimer = setTimeout(function () {
    dialMeter.classList.remove("show");
    dialStatus.textContent = "Volume " + Math.round(musicVolume * 100) + "%";
  }, 900);
}

function toggleMusic() {
  if (!audio) {
    startAudio()
      .then(function () { setMusic(!musicOn); })
      .catch(function () {
        audio = null;
        dialStatus.textContent = "Music couldn't load.";
      });
  } else {
    setMusic(!musicOn);
  }
}

// Turning: follow the pointer's angle around the dial's centre.
var turn = null;

function angleOf(event) {
  var box = dial.getBoundingClientRect();
  var x = event.clientX - (box.left + box.width / 2);
  var y = event.clientY - (box.top + box.height / 2);
  return Math.atan2(y, x) * 180 / Math.PI;
}

dial.addEventListener("pointerdown", function (event) {
  dial.setPointerCapture(event.pointerId);
  turn = { angle: angleOf(event), moved: 0 };
});

dial.addEventListener("pointermove", function (event) {
  if (!turn) return;
  var angle = angleOf(event);
  var change = angle - turn.angle;
  if (change > 180) change -= 360;
  if (change < -180) change += 360;
  turn.angle = angle;
  turn.moved += Math.abs(change);
  if (turn.moved > 12) setVolume(musicVolume + change / 270);
});

dial.addEventListener("pointerup", function () {
  // A press that didn't turn the dial is a click; a turn is not.
  dial.dataset.turned = turn && turn.moved > 12 ? "yes" : "";
  turn = null;
  if (dial.dataset.turned) hideMeterSoon();
});

dial.addEventListener("click", function () {
  if (dial.dataset.turned === "yes") {
    dial.dataset.turned = "";
    return;
  }
  toggleMusic();
});

// Keyboard: arrow keys turn the dial, Enter and Space press it.
dial.addEventListener("keydown", function (event) {
  var step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[event.key];
  if (step) {
    event.preventDefault();
    setVolume(musicVolume + step);
  }
});

showVolume();

// Pause when the tab is hidden, pick up again when it comes back.
document.addEventListener("visibilitychange", function () {
  if (!audio || !musicOn) return;
  if (document.hidden) audio.ctx.suspend();
  else audio.ctx.resume();
});
