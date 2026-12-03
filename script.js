
"use strict";

/* RUBICS TIMER - FIXED MOBILE VERSION */

const $ = id => document.getElementById(id);

const PUZZLES = [
  "3x3","2x2","4x4","5x5","6x6","7x7",
  "Pyraminx","Megaminx","Skewb","Square-1"
];

const NAMES = {
  "3x3":"3x3 Cube","2x2":"2x2 Cube",
  "4x4":"4x4 Cube","5x5":"5x5 Cube",
  "6x6":"6x6 Cube","7x7":"7x7 Cube",
  "Pyraminx":"Pyraminx","Megaminx":"Megaminx",
  "Skewb":"Skewb","Square-1":"Square-1"
};

const KEY = "rubics_timer_data_v2";

let data = {};
try {
  data = JSON.parse(localStorage.getItem(KEY)) || {};
} catch {
  data = {};
}

let puzzle = data.puzzle || "3x3";
let records = data.records || {};
let scramble = "";
let state = "idle";
let startTime = 0;
let elapsed = 0;
let frame = null;
let inspection = null;
let inspectionStart = 0;
let holdStarted = false;
let algorithm = "CFOP";
let toastTimer;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      puzzle, records, accent: data.accent,
      background: data.background,
      opacity: data.opacity,
      fontSize: data.fontSize,
      inspectionEnabled: data.inspectionEnabled,
      sound: data.sound
    }));
  } catch {
    message("Storage full. Try a smaller background image.");
  }
}

function message(text) {
  const box = $("toast");
  if (!box) return;
  box.textContent = text;
  box.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("show"), 2500);
}

function safe(text) {
  return String(text).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",
    '"':"&quot;","'":"&#39;"
  })[c]);
}

function format(ms) {
  if (ms === null || ms === undefined) return "--";
  if (ms === Infinity) return "DNF";

  const min = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const cent = Math.floor((ms % 1000) / 10);

  return min
    ? `${min}:${String(sec).padStart(2,"0")}.${String(cent).padStart(2,"0")}`
    : `${sec}.${String(cent).padStart(2,"0")}`;
}

function list() {
  if (!Array.isArray(records[puzzle])) records[puzzle] = [];
  return records[puzzle];
}

/* SCRAMBLE GENERATOR */

function randomMoves(count, faces) {
  const output = [];
  let previous = "";

  for (let i = 0; i < count; i++) {
    let face;
    do {
      face = faces[Math.floor(Math.random() * faces.length)];
    } while (face === previous);

    previous = face;
    output.push(face + ["", "'", "2"][Math.floor(Math.random() * 3)]);
  }

  return output.join(" ");
}

function generateScramble() {
  const configs = {
    "3x3": () => randomMoves(20, ["R","L","U","D","F","B"]),
    "2x2": () => randomMoves(11, ["R","U","F"]),
    "4x4": () => randomMoves(40, ["R","L","U","D","F","B","Rw","Uw","Fw"]),
    "5x5": () => randomMoves(60, ["R","L","U","D","F","B","Rw","Uw","Fw","Bw","Dw"]),
    "6x6": () => randomMoves(80, ["R","L","U","D","F","B","Rw","Uw","Fw","3Rw","3Uw"]),
    "7x7": () => randomMoves(100, ["R","L","U","D","F","B","Rw","Uw","Fw","3Rw","3Uw"]),
    "Pyraminx": () => randomMoves(10, ["U","L","R","B"]) + " " + randomMoves(4, ["u","l","r","b"]),
    "Megaminx": () => Array.from({length:7}, () =>
      "R++ D-- R++ D-- R++ D-- U R++ D-- R++ D-- R++ D-- U'"
    ).join(" "),
    "Skewb": () => randomMoves(11, ["R","L","U","B"]),
    "Square-1": () => Array.from({length:12}, () =>
      `(${Math.floor(Math.random()*12)-5},${Math.floor(Math.random()*12)-5}) /`
    ).join(" ")
  };

  scramble = configs[puzzle]();
  $("scrambleText").textContent = scramble;
}

/* PUZZLE SELECTION */

function setupPuzzles() {
  const select = $("puzzleSelect");
  select.innerHTML = "";

  PUZZLES.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = NAMES[name];
    select.appendChild(option);

    const button = document.createElement("button");
    button.className = "nav";
    button.dataset.puzzle = name;
    button.textContent = "◇ " + name;
    $("puzzleNav").appendChild(button);
  });

  select.addEventListener("change", () => choosePuzzle(select.value));
  choosePuzzle(puzzle);
}

function choosePuzzle(name) {
  if (!PUZZLES.includes(name)) return;
  if (state !== "idle") resetTimer();

  puzzle = name;
  $("puzzleSelect").value = name;
  $("currentPuzzle").textContent = NAMES[name];

  document.querySelectorAll("[data-puzzle]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.puzzle === name);
  });

  generateScramble();
  save();
  render();
}

/* TIMER */

function display(ms) {
  $("timerDisplay").textContent = format(ms);
}

function sound(frequency) {
  if (!$("soundToggle").checked) return;

  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    const audio = new Audio();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();

    oscillator.frequency.value = frequency;
    gain.gain.value = .04;
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + .08);
  } catch {}
}

function startTimer() {
  clearInterval(inspection);
  state = "running";
  startTime = performance.now();

  $("timerDisplay").classList.remove("ready");
  $("timerDisplay").classList.add("running");
  $("timerHint").textContent = "SOLVING · PRESS TO STOP";
  $("startButton").textContent = "STOP TIMER";

  sound(700);
  tick();
}

function tick() {
  if (state !== "running") return;
  elapsed = performance.now() - startTime;
  display(elapsed);
  frame = requestAnimationFrame(tick);
}

function stopTimer() {
  if (state !== "running") return;

  cancelAnimationFrame(frame);
  elapsed = performance.now() - startTime;
  state = "idle";

  $("timerDisplay").classList.remove("running","ready");
  $("timerHint").textContent = "SOLVE COMPLETED";
  $("startButton").textContent = "START TIMER";

  $("plusTwoButton").disabled = false;
  $("dnfButton").disabled = false;

  sound(500);
  addSolve(elapsed);
}

function beginInspection() {
  state = "inspection";
  inspectionStart = performance.now();

  $("timerDisplay").classList.add("ready");
  $("timerHint").textContent = "15 SECOND INSPECTION";
  $("startButton").textContent = "START SOLVE";

  inspection = setInterval(() => {
    const remaining = Math.max(0,
      15 - Math.floor((performance.now() - inspectionStart) / 1000)
    );
    $("timerDisplay").textContent = remaining;

    if (remaining === 0) {
      clearInterval(inspection);
      $("timerHint").textContent = "INSPECTION ENDED";
    }
  }, 100);
}

function activateTimer() {
  if (state === "running") {
    stopTimer();
    return;
  }

  if (state === "inspection") {
    startTimer();
    return;
  }

  if (state === "holding") {
    startTimer();
    return;
  }

  if ($("inspectionToggle").checked) {
    beginInspection();
  } else {
    startTimer();
  }
}

function resetTimer() {
  cancelAnimationFrame(frame);
  clearInterval(inspection);
  state = "idle";
  elapsed = 0;

  display(0);
  $("timerDisplay").classList.remove("running","ready");
  $("timerHint").textContent = "PRESS SPACE OR TAP START";
  $("startButton").textContent = "START TIMER";
  $("plusTwoButton").disabled = true;
  $("dnfButton").disabled = true;
}

/* RECORDS */

function addSolve(time) {
  list().push({
    id: Date.now() + Math.random(),
    time,
    penalty: "OK",
    scramble,
    date: new Date().toISOString()
  });

  generateScramble();
  save();
  render();
}

function applyPenalty(penalty) {
  const solves = list();
  if (!solves.length) return;

  solves[solves.length - 1].penalty = penalty;
  save();
  render();
  message(penalty === "DNF" ? "DNF applied" : "+2 seconds applied");
}

function value(s) {
  if (s.penalty === "DNF") return Infinity;
  return s.time + (s.penalty === "+2" ? 2000 : 0);
}

function average(count) {
  const solves = list();
  if (solves.length < count) return null;

  const values = solves.slice(-count).map(value);
  if (values.includes(Infinity)) return Infinity;

  values.sort((a,b) => a-b);
  const trimmed = count >= 5 ? values.slice(1,-1) : values;
  return trimmed.reduce((a,b) => a+b,0) / trimmed.length;
}

function best() {
  const values = list().map(value).filter(Number.isFinite);
  return values.length ? Math.min(...values) : null;
}

function worst() {
  const values = list().map(value).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

function overall() {
  const values = list().map(value).filter(Number.isFinite);
  return values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
}

function resultText(s) {
  if (s.penalty === "DNF") return "DNF";
  return format(value(s)) + (s.penalty === "+2" ? " (+2)" : "");
}

function renderStats() {
  const solves = list();

  $("sessionCount").textContent = solves.length;
  $("bestTime").textContent = best() === null ? "--" : format(best());
  $("ao5").textContent = format(average(5));
  $("ao12").textContent = format(average(12));

  $("totalStat").textContent = solves.length;
  $("bestStat").textContent = $("bestTime").textContent;
  $("worstStat").textContent = worst() === null ? "--" : format(worst());
  $("averageStat").textContent = format(overall());
  $("statAo5").textContent = $("ao5").textContent;
  $("statAo12").textContent = $("ao12").textContent;
}

function renderTables() {
  const solves = list();

  $("recentTable").innerHTML = solves.length
    ? solves.slice(-5).reverse().map((s,i) => `
      <tr>
        <td>${solves.length-i}</td>
        <td>${resultText(s)}</td>
        <td class="scramble-cell">${safe(s.scramble)}</td>
        <td>${new Date(s.date).toLocaleDateString()}</td>
      </tr>`).join("")
    : `<tr><td colspan="4" class="empty">No solves yet. Start your first solve!</td></tr>`;

  $("historyTable").innerHTML = solves.length
    ? solves.slice().reverse().map((s,i) => `
      <tr>
        <td>${solves.length-i}</td>
        <td>${resultText(s)}</td>
        <td class="scramble-cell">${safe(s.scramble)}</td>
        <td>${new Date(s.date).toLocaleString()}</td>
        <td><button class="secondary danger delete-solve" data-id="${s.id}">Delete</button></td>
      </tr>`).join("")
    : `<tr><td colspan="5" class="empty">No records yet.</td></tr>`;
}

function render() {
  renderStats();
  renderTables();
  drawChart();
}

/* PROGRESS CHART */

function drawChart() {
  const canvas = $("progressChart");
  if (!canvas) return;

  const width = canvas.clientWidth || 500;
  const height = 260;
  const ratio = window.devicePixelRatio || 1;

  canvas.width = width * ratio;
  canvas.height = height * ratio;

  const ctx = canvas.getContext("2d");
  ctx.scale(ratio,ratio);
  ctx.clearRect(0,0,width,height);

  const values = list().filter(s => Number.isFinite(value(s)))
    .slice(-30).map(s => value(s)/1000);

  if (!values.length) {
    ctx.fillStyle = "#8794a8";
    ctx.textAlign = "center";
    ctx.font = "12px Arial";
    ctx.fillText("Complete solves to view your progress",width/2,130);
    return;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(1,max-min);
  const left = 35, right = 15, top = 20, bottom = 35;
  const plotW = width-left-right;
  const plotH = height-top-bottom;

  ctx.strokeStyle = "#263247";
  ctx.fillStyle = "#8794a8";
  ctx.font = "10px Arial";

  for (let i=0;i<4;i++) {
    const y = top + plotH*i/3;
    ctx.beginPath();
    ctx.moveTo(left,y);
    ctx.lineTo(width-right,y);
    ctx.stroke();

    ctx.fillText((max-range*i/3).toFixed(1)+"s",2,y+3);
  }

  ctx.beginPath();
  values.forEach((v,i) => {
    const x = left + (values.length===1 ? plotW/2 : i/(values.length-1)*plotW);
    const y = top + (max-v)/range*plotH;
    i ? ctx.lineTo(x,y) : ctx.moveTo(x,y);
  });

  ctx.strokeStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent").trim();
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

/* ALGORITHMS */

const ALGORITHMS = {
  "CFOP": [
    ["Cross","Plan and solve the four cross edges."],
    ["F2L","R U R' U'"],
    ["OLL","R U R' U R U2 R'"],
    ["PLL","R U R' U' R' F R2 U' R' U' R U R' F'"]
  ],
  "F2L": [
    ["Right insertion","U R U' R'"],
    ["Left insertion","U' L' U L"],
    ["Pair insertion","R U R' U'"],
    ["Basic setup","U R U' R'"]
  ],
  "OLL": [
    ["Sune","R U R' U R U2 R'"],
    ["Anti-Sune","R U2 R' U' R U' R'"],
    ["T-shape","F R U R' U' F'"]
  ],
  "PLL": [
    ["T Perm","R U R' U' R' F R2 U' R' U' R U R' F'"],
    ["H Perm","M2 U M2 U2 M2 U M2"],
    ["U Perm","R U' R U R U R U' R' U' R2"]
  ],
  "2-Look OLL": [
    ["Cross","F R U R' U' F'"],
    ["Orientation","R U R' U R U2 R'"]
  ],
  "2-Look PLL": [
    ["Corner permutation","x R' U R' D2 R U' R' D2 R2 x'"],
    ["Edge permutation","M2 U M2 U2 M2 U M2"]
  ],
  "Beginner": [
    ["First layer","R U R'"],
    ["Middle layer","U R U' R' U' F' U F"],
    ["Last layer","R U R' U R U2 R'"]
  ]
};

function renderAlgorithms() {
  const names = Object.keys(ALGORITHMS);

  $("algorithmTabs").innerHTML = names.map(name => `
    <button class="algorithm-tab ${algorithm===name?"active":""}" data-alg="${name}">${name}</button>
  `).join("");

  $("algorithmContent").innerHTML = ALGORITHMS[algorithm].map(item => `
    <div class="algorithm-item">
      <b>${safe(item[0])}</b>
      <p>${safe(item[1])}</p>
      <button class="secondary copy-alg" data-text="${safe(item[1])}">Copy Algorithm</button>
    </div>
  `).join("");
}

/* CLIPBOARD AND CSV */

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    message("Copied successfully");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    message("Copied successfully");
  }
}

function exportCSV() {
  if (!list().length) return message("No records to export");

  const rows = [
    ["Puzzle","Time","Penalty","Scramble","Date"],
    ...list().map(s => [puzzle,s.time,s.penalty,s.scramble,s.date])
  ];

  const csv = rows.map(row =>
    row.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")
  ).join("\n");

  const url = URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = `rubics-${puzzle}-history.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* NAVIGATION */

function showPage(name) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  const page = $(name+"Page");
  if (!page) return;

  page.classList.add("active");

  document.querySelectorAll(".nav[data-page]").forEach(btn => {
    btn.classList.toggle("active",btn.dataset.page===name);
  });

  $("pageTitle").textContent = {
    timer:"Timer",statistics:"Statistics",
    history:"Solve History",algorithms:"Algorithms",
    settings:"Settings"
  }[name];

  $("breadcrumb").textContent = name.toUpperCase();
  $("sidebar").classList.remove("open");

  if (name==="statistics") drawChart();
}

/* BACKGROUND AND APPEARANCE */

function applyBackground(url) {
  document.documentElement.style.setProperty(
    "--custom-bg",url ? `url("${url}")` : "none"
  );
}

function applyOpacity(value) {
  const overlay = .88 - (Number(value)/100)*.72;
  document.documentElement.style.setProperty("--overlay",overlay);
}

function applyAppearance() {
  if (data.accent) {
    document.documentElement.style.setProperty("--accent",data.accent);
    $("accentColor").value=data.accent;
  }

  if (data.background) {
    applyBackground(data.background);
  }

  if (data.opacity !== undefined) {
    $("backgroundOpacity").value=data.opacity;
    applyOpacity(data.opacity);
  }

  if (data.fontSize) {
    $("timerFontSize").value=data.fontSize;
    $("timerDisplay").style.fontSize=data.fontSize+"px";
  }

  $("inspectionToggle").checked=!!data.inspectionEnabled;
  $("settingsInspection").checked=!!data.inspectionEnabled;
  $("soundToggle").checked=!!data.sound;
}

function resizeImage(file,callback) {
  const reader = new FileReader();

  reader.onload = event => {
    const img = new Image();

    img.onload = () => {
      const maxWidth = 1600;
      const scale = Math.min(1,maxWidth/img.width);
      const canvas = document.createElement("canvas");

      canvas.width = Math.round(img.width*scale);
      canvas.height = Math.round(img.height*scale);

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img,0,0,canvas.width,canvas.height);

      callback(canvas.toDataURL("image/jpeg",.78));
    };

    img.onerror = () => message("Cannot open this image.");
    img.src = event.target.result;
  };

  reader.onerror = () => message("Unable to read image.");
  reader.readAsDataURL(file);
}

function setupAppearance() {
  $("accentColor").addEventListener("input",e => {
    data.accent=e.target.value;
    document.documentElement.style.setProperty("--accent",data.accent);
    save();
    drawChart();
  });

  $("backgroundOpacity").addEventListener("input",e => {
    data.opacity=Number(e.target.value);
    applyOpacity(data.opacity);
    save();
  });

  $("timerFontSize").addEventListener("input",e => {
    data.fontSize=Number(e.target.value);
    $("timerDisplay").style.fontSize=data.fontSize+"px";
    save();
  });

  $("backgroundUpload").addEventListener("change",e => {
    const file=e.target.files && e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      message("Please choose an image file.");
      return;
    }

    if (file.size>10*1024*1024) {
      message("Choose an image smaller than 10 MB.");
      return;
    }

    message("Preparing background...");

    resizeImage(file,url => {
      data.background=url;
      applyBackground(url);
      save();
      message("Background saved successfully!");
    });
  });

  $("inspectionToggle").addEventListener("change",e => {
    data.inspectionEnabled=e.target.checked;
    $("settingsInspection").checked=e.target.checked;
    save();
  });

  $("settingsInspection").addEventListener("change",e => {
    data.inspectionEnabled=e.target.checked;
    $("inspectionToggle").checked=e.target.checked;
    save();
  });

  $("soundToggle").addEventListener("change",e => {
    data.sound=e.target.checked;
    save();
  });

  $("resetAppearance").addEventListener("click",() => {
    data.accent="#b8f36b";
    data.background=null;
    data.opacity=20;
    data.fontSize=100;

    $("accentColor").value=data.accent;
    $("backgroundUpload").value="";
    $("backgroundOpacity").value=20;
    $("timerFontSize").value=100;

    applyBackground(null);
    applyOpacity(20);
    $("timerDisplay").style.fontSize="";
    document.documentElement.style.setProperty("--accent",data.accent);

    save();
    message("Appearance restored!");
  });
}

/* EVENT CONTROLS */

function setupEvents() {
  document.addEventListener("click",e => {
    const pageButton=e.target.closest("[data-page]");
    if(pageButton) showPage(pageButton.dataset.page);

    const goto=e.target.closest("[data-goto]");
    if(goto) showPage(goto.dataset.goto);

    const puzzleButton=e.target.closest("[data-puzzle]");
    if(puzzleButton) choosePuzzle(puzzleButton.dataset.puzzle);

    const alg=e.target.closest("[data-alg]");
    if(alg) {
      algorithm=alg.dataset.alg;
      renderAlgorithms();
    }

    const copy=e.target.closest("[data-text]");
    if(copy) copyText(copy.dataset.text);

    const del=e.target.closest(".delete-solve");
    if(del) {
      records[puzzle]=list().filter(s=>String(s.id)!==del.dataset.id);
      save();
      render();
      message("Solve deleted");
    }
  });

  $("menuBtn").addEventListener("click",() => {
    $("sidebar").classList.toggle("open");
  });

  $("newScramble").addEventListener("click",() => {
    if(state!=="idle") return message("Stop the timer first");
    generateScramble();
  });

  $("copyScramble").addEventListener("click",() => copyText(scramble));

  $("startButton").addEventListener("click",activateTimer);
  $("plusTwoButton").addEventListener("click",() => applyPenalty("+2"));
  $("dnfButton").addEventListener("click",() => applyPenalty("DNF"));
  $("exportCSV").addEventListener("click",exportCSV);

  $("clearHistory").addEventListener("click",() => {
    if(!list().length) return message("No records to clear");
    if(confirm("Delete all records for "+puzzle+"?")) {
      records[puzzle]=[];
      save();
      render();
      message("History cleared");
    }
  });

  document.addEventListener("keydown",e => {
    if(e.code!=="Space" || e.repeat) return;

    const tag=document.activeElement?.tagName;
    if(["INPUT","TEXTAREA","SELECT","BUTTON"].includes(tag)) return;

    e.preventDefault();

    if(state==="running") stopTimer();
    else if(state==="inspection") startTimer();
    else if(state==="idle") {
      state="holding";
      holdStarted=true;
      $("timerDisplay").classList.add("ready");
      $("timerHint").textContent="RELEASE TO START";
    }
  });

  document.addEventListener("keyup",e => {
    if(e.code!=="Space") return;

    if(state==="holding" && holdStarted) {
      holdStarted=false;
      if($("inspectionToggle").checked) beginInspection();
      else startTimer();
    }
  });

  window.addEventListener("blur",() => {
    if(state==="holding") resetTimer();
  });

  window.addEventListener("resize",drawChart);
}

/* START APPLICATION */

function init() {
  setupPuzzles();
  setupEvents();
  setupAppearance();
  generateScramble();
  renderAlgorithms();
  render();

  $("puzzleSelect").value=puzzle;
  $("currentPuzzle").textContent=NAMES[puzzle];

  message("RUBICS TIMER READY");
}

init();

