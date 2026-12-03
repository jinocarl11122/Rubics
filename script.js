
"use strict";

/* RUBICS TIMER - Version 1.0 */

const PUZZLES = [
  "3x3","2x2","4x4","5x5","6x6","7x7",
  "Pyraminx","Megaminx","Skewb","Square-1"
];

const PUZZLE_NAMES = {
  "3x3":"3x3 Cube","2x2":"2x2 Cube",
  "4x4":"4x4 Cube","5x5":"5x5 Cube",
  "6x6":"6x6 Cube","7x7":"7x7 Cube",
  "Pyraminx":"Pyraminx","Megaminx":"Megaminx",
  "Skewb":"Skewb","Square-1":"Square-1"
};

const $ = id => document.getElementById(id);

let puzzle = localStorage.getItem("rubicsPuzzle") || "3x3";
let records = JSON.parse(localStorage.getItem("rubicsRecords") || "{}");
let scramble = "";
let timerState = "idle";
let startTime = 0;
let elapsed = 0;
let raf = null;
let inspectionStart = 0;
let inspectionInterval = null;
let holdReady = false;
let selectedAlgorithm = "CFOP";
let audioContext = null;

function saveRecords(){
  localStorage.setItem("rubicsRecords",JSON.stringify(records));
}

function getRecords(){
  return records[puzzle] || [];
}

function ensureRecords(){
  if(!Array.isArray(records[puzzle])) records[puzzle] = [];
}

function escapeHTML(value){
  return String(value).replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",
    '"':"&quot;","'":"&#39;"
  })[c]);
}

function notify(message){
  const toast=$("toast");
  toast.textContent=message;
  toast.classList.add("show");
  clearTimeout(notify.timeout);
  notify.timeout=setTimeout(()=>toast.classList.remove("show"),2300);
}

function formatTime(ms){
  if(ms===null || ms===undefined) return "--";
  if(ms==="DNF") return "DNF";
  const total=Math.max(0,ms);
  const minutes=Math.floor(total/60000);
  const seconds=Math.floor((total%60000)/1000);
  const hundredths=Math.floor((total%1000)/10);
  if(minutes>0){
    return `${minutes}:${String(seconds).padStart(2,"0")}.${String(hundredths).padStart(2,"0")}`;
  }
  return `${seconds}.${String(hundredths).padStart(2,"0")}`;
}

function scrambleMoves(count,faces){
  const result=[];
  let previous="";
  for(let i=0;i<count;i++){
    let face;
    do{
      face=faces[Math.floor(Math.random()*faces.length)];
    }while(face===previous);
    previous=face;
    const suffix=["","'","2"][Math.floor(Math.random()*3)];
    result.push(face+suffix);
  }
  return result.join(" ");
}

function generateScramble(){
  const configs={
    "3x3":()=>scrambleMoves(20,["R","L","U","D","F","B"]),
    "2x2":()=>scrambleMoves(11,["R","U","F"]),
    "4x4":()=>scrambleMoves(40,["R","L","U","D","F","B","Rw","Lw","Uw"]),
    "5x5":()=>scrambleMoves(60,["R","L","U","D","F","B","Rw","Lw","Uw","Dw","Fw","Bw"]),
    "6x6":()=>scrambleMoves(80,["R","L","U","D","F","B","Rw","Lw","Uw","Dw","Fw","Bw","3Rw","3Uw"]),
    "7x7":()=>scrambleMoves(100,["R","L","U","D","F","B","Rw","Lw","Uw","Dw","Fw","Bw","3Rw","3Uw"]),
    "Pyraminx":()=>{
      let s=scrambleMoves(10,["U","L","R","B"]);
      return s+" "+scrambleMoves(4,["u","l","r","b"]);
    },
    "Megaminx":()=>{
      let result=[];
      for(let i=0;i<7;i++){
        result.push("R++ D-- R++ D-- R++ D-- U ");
        result.push("R++ D-- R++ D-- R++ D-- U'");
      }
      return result.join(" ");
    },
    "Skewb":()=>scrambleMoves(11,["R","L","U","B"]),
    "Square-1":()=>{
      let result=[];
      for(let i=0;i<12;i++){
        const a=Math.floor(Math.random()*12)-5;
        const b=Math.floor(Math.random()*12)-5;
        result.push(`(${a},${b}) /`);
      }
      return result.join(" ");
    }
  };
  scramble=configs[puzzle]();
  $("scrambleText").textContent=scramble;
}

function selectPuzzle(value){
  if(!PUZZLES.includes(value)) return;
  if(timerState!=="idle") resetTimer();
  puzzle=value;
  localStorage.setItem("rubicsPuzzle",puzzle);
  $("puzzleSelect").value=puzzle;
  $("currentPuzzle").textContent=PUZZLE_NAMES[puzzle];
  document.querySelectorAll("#puzzleNav .nav").forEach(btn=>{
    btn.classList.toggle("active",btn.dataset.puzzle===puzzle);
  });
  generateScramble();
  renderAll();
}

function setupPuzzles(){
  const select=$("puzzleSelect");
  PUZZLES.forEach(name=>{
    const option=document.createElement("option");
    option.value=name;
    option.textContent=PUZZLE_NAMES[name];
    select.appendChild(option);

    const button=document.createElement("button");
    button.className="nav";
    button.dataset.puzzle=name;
    button.innerHTML=`◇ <span>${escapeHTML(name)}</span>`;
    button.addEventListener("click",()=>selectPuzzle(name));
    $("puzzleNav").appendChild(button);
  });
  select.value=puzzle;
  select.addEventListener("change",e=>selectPuzzle(e.target.value));
  $("currentPuzzle").textContent=PUZZLE_NAMES[puzzle];
}

function displayTimer(ms){
  $("timerDisplay").textContent=formatTime(ms);
}

function playSound(frequency=650){
  if(!$("soundToggle").checked) return;
  try{
    audioContext ||= new (window.AudioContext||window.webkitAudioContext)();
    const oscillator=audioContext.createOscillator();
    const gain=audioContext.createGain();
    oscillator.frequency.value=frequency;
    gain.gain.value=.04;
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime+.09);
  }catch(e){}
}

function startRun(){
  clearInterval(inspectionInterval);
  timerState="running";
  startTime=performance.now();
  elapsed=0;
  $("timerDisplay").classList.remove("ready");
  $("timerDisplay").classList.add("running");
  $("timerHint").textContent="SOLVING... PRESS SPACE TO STOP";
  $("startButton").textContent="STOP TIMER";
  playSound(750);
  tick();
}

function tick(){
  if(timerState!=="running") return;
  elapsed=performance.now()-startTime;
  displayTimer(elapsed);
  raf=requestAnimationFrame(tick);
}

function stopRun(){
  if(timerState!=="running") return;
  cancelAnimationFrame(raf);
  elapsed=performance.now()-startTime;
  timerState="idle";
  $("timerDisplay").classList.remove("running","ready");
  $("timerHint").textContent="SOLVE COMPLETED";
  $("startButton").textContent="START TIMER";
  $("plusTwoButton").disabled=false;
  $("dnfButton").disabled=false;
  playSound(500);
  saveSolve(elapsed);
}

function beginInspection(){
  timerState="inspection";
  inspectionStart=performance.now();
  $("timerHint").textContent="INSPECTION: 15 SECONDS";
  $("startButton").textContent="START SOLVE";
  $("timerDisplay").classList.add("ready");
  $("timerDisplay").textContent="15";
  inspectionInterval=setInterval(()=>{
    const remaining=15-Math.floor((performance.now()-inspectionStart)/1000);
    $("timerDisplay").textContent=String(Math.max(0,remaining));
    if(remaining<=0){
      clearInterval(inspectionInterval);
      $("timerHint").textContent="INSPECTION ENDED";
      $("timerDisplay").textContent="0";
    }
  },100);
}

function activateTimer(){
  if(timerState==="running"){
    stopRun();
    return;
  }
  if(timerState==="inspection"){
    clearInterval(inspectionInterval);
    startRun();
    return;
  }
  if(timerState==="holding"){
    startRun();
    return;
  }
  if($("inspectionToggle").checked){
    beginInspection();
  }else{
    startRun();
  }
}

function resetTimer(){
  cancelAnimationFrame(raf);
  clearInterval(inspectionInterval);
  timerState="idle";
  elapsed=0;
  displayTimer(0);
  $("timerDisplay").classList.remove("ready","running");
  $("timerHint").textContent="PRESS SPACE OR HOLD START";
  $("startButton").textContent="START TIMER";
  $("plusTwoButton").disabled=true;
  $("dnfButton").disabled=true;
}

function saveSolve(time,penalty="OK"){
  ensureRecords();
  records[puzzle].push({
    id:Date.now()+Math.random(),
    time,
    penalty,
    scramble,
    date:new Date().toISOString()
  });
  saveRecords();
  generateScramble();
  renderAll();
}

function applyPenalty(penalty){
  const list=getRecords();
  if(!list.length) return;
  list[list.length-1].penalty=penalty;
  saveRecords();
  renderAll();
  notify(penalty==="DNF"?"Last solve marked DNF":"2-second penalty applied");
}

function solveValue(solve){
  if(solve.penalty==="DNF") return Infinity;
  return solve.time+(solve.penalty==="+2"?2000:0);
}

function averageOf(list,count){
  if(list.length<count) return null;
  const recent=list.slice(-count);
  const values=recent.map(solveValue);
  if(values.some(v=>!Number.isFinite(v))) return Infinity;
  values.sort((a,b)=>a-b);
  const trimmed=count>=5?values.slice(1,-1):values;
  return trimmed.reduce((a,b)=>a+b,0)/trimmed.length;
}

function averageText(value){
  if(value===null) return "--";
  if(value===Infinity) return "DNF";
  return formatTime(value);
}

function bestSolve(list){
  const valid=list.filter(s=>Number.isFinite(solveValue(s)));
  return valid.length?Math.min(...valid.map(s=>solveValue(s))):null;
}

function worstSolve(list){
  const valid=list.filter(s=>Number.isFinite(solveValue(s)));
  return valid.length?Math.max(...valid.map(s=>solveValue(s))):null;
}

function overallAverage(list){
  const valid=list.filter(s=>Number.isFinite(solveValue(s)));
  if(!valid.length) return null;
  return valid.reduce((sum,s)=>sum+solveValue(s),0)/valid.length;
}

function renderStats(){
  const list=getRecords();
  $("sessionCount").textContent=list.length;
  $("bestTime").textContent=bestSolve(list)===null?"--":formatTime(bestSolve(list));
  $("ao5").textContent=averageText(averageOf(list,5));
  $("ao12").textContent=averageText(averageOf(list,12));

  $("totalStat").textContent=list.length;
  $("bestStat").textContent=$("bestTime").textContent;
  $("worstStat").textContent=worstSolve(list)===null?"--":formatTime(worstSolve(list));
  $("averageStat").textContent=averageText(overallAverage(list));
  $("statAo5").textContent=$("ao5").textContent;
  $("statAo12").textContent=$("ao12").textContent;
}

function recordLabel(solve){
  if(solve.penalty==="DNF") return "DNF";
  return formatTime(solve.time+(solve.penalty==="+2"?2000:0))+
    (solve.penalty==="+2"?" (+2)":"");
}

function dateLabel(date){
  return new Date(date).toLocaleString();
}

function renderRecent(){
  const list=getRecords().slice(-5).reverse();
  $("recentTable").innerHTML=list.length?list.map((s,i)=>`
    <tr>
      <td>${getRecords().length-i}</td>
      <td>${recordLabel(s)}</td>
      <td class="scramble-cell" title="${escapeHTML(s.scramble)}">${escapeHTML(s.scramble)}</td>
      <td>${dateLabel(s.date)}</td>
    </tr>`).join(""):`<tr><td colspan="4" class="empty">No solves yet. Start your first solve!</td></tr>`;
}

function renderHistory(){
  const list=getRecords().slice().reverse();
  $("historyTable").innerHTML=list.length?list.map((s,i)=>`
    <tr>
      <td>${list.length-i}</td>
      <td>${recordLabel(s)}</td>
      <td class="scramble-cell" title="${escapeHTML(s.scramble)}">${escapeHTML(s.scramble)}</td>
      <td>${dateLabel(s.date)}</td>
      <td><button class="secondary danger delete-solve" data-id="${s.id}">Delete</button></td>
    </tr>`).join(""):`<tr><td colspan="5" class="empty">No solve records found.</td></tr>`;

  document.querySelectorAll(".delete-solve").forEach(button=>{
    button.addEventListener("click",()=>{
      records[puzzle]=getRecords().filter(s=>String(s.id)!==button.dataset.id);
      saveRecords();
      renderAll();
      notify("Solve deleted");
    });
  });
}

function renderAll(){
  renderStats();
  renderRecent();
  renderHistory();
  drawChart();
}

function drawChart(){
  const canvas=$("progressChart");
  if(!canvas) return;
  const ctx=canvas.getContext("2d");
  const width=canvas.clientWidth;
  const height=260;
  const dpr=window.devicePixelRatio||1;
  canvas.width=width*dpr;
  canvas.height=height*dpr;
  ctx.scale(dpr,dpr);
  ctx.clearRect(0,0,width,height);

  const list=getRecords().filter(s=>Number.isFinite(solveValue(s))).slice(-30);
  if(!list.length){
    ctx.fillStyle="#8794a8";
    ctx.font="12px Inter";
    ctx.textAlign="center";
    ctx.fillText("Complete some solves to see your progress",width/2,130);
    return;
  }

  const values=list.map(s=>solveValue(s)/1000);
  const min=Math.min(...values);
  const max=Math.max(...values);
  const range=Math.max(1,max-min);
  const left=35,right=15,top=20,bottom=35;
  const plotW=width-left-right;
  const plotH=height-top-bottom;

  ctx.strokeStyle="#263247";
  ctx.lineWidth=1;
  ctx.fillStyle="#8794a8";
  ctx.font="10px Inter";
  for(let i=0;i<4;i++){
    const y=top+(plotH/3)*i;
    ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(width-right,y);ctx.stroke();
    const val=max-(range/3)*i;
    ctx.fillText(val.toFixed(1)+"s",2,y+3);
  }

  const points=values.map((v,i)=>({
    x:left+(values.length===1?plotW/2:i/(values.length-1)*plotW),
    y:top+(max-v)/range*plotH
  }));

  ctx.beginPath();
  points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
  ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  ctx.lineWidth=2.5;
  ctx.stroke();

  points.forEach(p=>{
    ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);
    ctx.fillStyle="#b8f36b";ctx.fill();
  });

  ctx.fillStyle="#8794a8";
  ctx.textAlign="center";
  ctx.fillText("OLDER SOLVES",left+35,height-8);
  ctx.fillText("LATEST SOLVES",width-right-40,height-8);
}

const ALGORITHMS={
  "CFOP":[
    ["Cross","Solve the four cross edges on the first layer.","Practice efficient cross planning."],
    ["F2L","R U R' U'","Example insertion sequence; F2L has many cases."],
    ["OLL","R U2 R' U' R U' R'","One example of an OLL algorithm."],
    ["PLL","R U R' U' R' F R2 U' R' U' R U R' F'","One example PLL sequence."]
  ],
  "F2L":[
    ["Basic Pair Insertion","U R U' R'","A basic insertion sequence."],
    ["Right Pair Insertion","U R U' R'","Example right-side insertion."],
    ["Left Pair Insertion","U' L' U L","Example left-side insertion."],
    ["Pair Setup","U R U' R'","Learn to pair corner and edge pieces."]
  ],
  "OLL":[
    ["Sune","R U R' U R U2 R'","Common OLL case."],
    ["Anti-Sune","R U2 R' U' R U' R'","Common OLL case."],
    ["T-Shape","F R U R' U' F'","A familiar orientation sequence."],
    ["Line","F R U R' U' F'","Example line orientation sequence."]
  ],
  "PLL":[
    ["T Perm","R U R' U' R' F R2 U' R' U' R U R' F'","T permutation example."],
    ["U Perm","R U' R U R U R U' R' U' R2","Example U permutation."],
    ["A Perm","x R' U R' D2 R U' R' D2 R2 x'","Example A permutation."],
    ["H Perm","M2 U M2 U2 M2 U M2","Example H permutation."]
  ],
  "2-Look OLL":[
    ["Orientation Step 1","F R U R' U' F'","Orient the top cross."],
    ["Orientation Step 2","R U R' U R U2 R'","Finish top orientation example."]
  ],
  "2-Look PLL":[
    ["Corner Permutation","x R' U R' D2 R U' R' D2 R2 x'","Example corner permutation."],
    ["Edge Permutation","M2 U M2 U2 M2 U M2","Example edge permutation."]
  ],
  "Beginner":[
    ["White Cross","F R U R' U' F'","Learn to make the first-layer cross."],
    ["First Layer","R U R'","Basic corner insertion example."],
    ["Middle Layer","U R U' R' U' F' U F","Example right middle-layer insertion."],
    ["Last Layer","R U R' U R U2 R'","Example last-layer orientation."]
  ]
};

function renderAlgorithms(){
  const names=Object.keys(ALGORITHMS);
  $("algorithmTabs").innerHTML=names.map(name=>`
    <button class="algorithm-tab ${name===selectedAlgorithm?"active":""}" data-alg="${name}">${name}</button>
  `).join("");

  document.querySelectorAll(".algorithm-tab").forEach(button=>{
    button.addEventListener("click",()=>{
      selectedAlgorithm=button.dataset.alg;
      renderAlgorithms();
    });
  });

  $("algorithmContent").innerHTML=ALGORITHMS[selectedAlgorithm].map(item=>`
    <div class="algorithm-item">
      <b>${escapeHTML(item[0])}</b>
      <p>${escapeHTML(item[1])}</p>
      <small>${escapeHTML(item[2])}</small>
      <button class="secondary copy-alg" data-algorithm="${escapeHTML(item[1])}">Copy Algorithm</button>
    </div>
  `).join("");

  document.querySelectorAll(".copy-alg").forEach(button=>{
    button.addEventListener("click",async()=>{
      await copyText(button.dataset.algorithm);
    });
  });
}

async function copyText(text){
  try{
    await navigator.clipboard.writeText(text);
    notify("Copied to clipboard");
  }catch(e){
    notify("Copy not supported by this browser");
  }
}

function exportCSV(){
  const list=getRecords();
  if(!list.length){notify("No records to export");return;}
  const rows=[
    ["Puzzle","Time","Penalty","Scramble","Date"],
    ...list.map(s=>[puzzle,s.time,s.penalty,s.scramble,s.date])
  ];
  const csv=rows.map(row=>row.map(value=>`"${String(value).replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;
  link.download=`rubics-${puzzle}-solves.csv`;
  link.click();
  URL.revokeObjectURL(url);
  notify("CSV exported");
}

function showPage(name){
  document.querySelectorAll(".page").forEach(page=>page.classList.remove("active"));
  const page=$(name+"Page");
  if(!page)return;
  page.classList.add("active");
  document.querySelectorAll(".nav[data-page]").forEach(btn=>{
    btn.classList.toggle("active",btn.dataset.page===name);
  });
  $("pageTitle").textContent=name==="timer"?"Timer":
    name==="statistics"?"Statistics":
    name==="history"?"Solve History":
    name==="algorithms"?"Algorithms":"Settings";
  $("breadcrumb").textContent=name.toUpperCase();
  $("sidebar").classList.remove("open");
  if(name==="statistics") drawChart();
}

function setupNavigation(){
  document.querySelectorAll(".nav[data-page]").forEach(button=>{
    button.addEventListener("click",()=>showPage(button.dataset.page));
  });
  document.querySelectorAll("[data-goto]").forEach(button=>{
    button.addEventListener("click",()=>showPage(button.dataset.goto));
  });
  $("menuBtn").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
}

function setupControls(){
  $("newScramble").addEventListener("click",()=>{
    if(timerState!=="idle"){notify("Stop the timer first");return;}
    generateScramble();
  });

  $("copyScramble").addEventListener("click",()=>copyText(scramble));
  $("startButton").addEventListener("click",()=>{
    if(timerState==="idle") activateTimer();
    else activateTimer();
  });

  $("plusTwoButton").addEventListener("click",()=>applyPenalty("+2"));
  $("dnfButton").addEventListener("click",()=>applyPenalty("DNF"));

  $("inspectionToggle").addEventListener("change",e=>{
    $("settingsInspection").checked=e.target.checked;
  });
  $("settingsInspection").addEventListener("change",e=>{
    $("inspectionToggle").checked=e.target.checked;
  });

  $("clearHistory").addEventListener("click",()=>{
    if(!getRecords().length){notify("History is already empty");return;}
    if(confirm(`Delete all ${puzzle} solve records?`)){
      records[puzzle]=[];
      saveRecords();
      renderAll();
      notify("History cleared");
    }
  });

  $("exportCSV").addEventListener("click",exportCSV);
}

function setupKeyboard(){
  document.addEventListener("keydown",e=>{
    if(e.code!=="Space"||e.repeat)return;
    const tag=document.activeElement?.tagName;
    if(["INPUT","TEXTAREA","SELECT","BUTTON"].includes(tag))return;
    e.preventDefault();

    if(timerState==="running"){
      stopRun();
    }else if(timerState==="inspection"){
      startRun();
    }else if(timerState==="idle"){
      timerState="holding";
      holdReady=false;
      $("timerDisplay").classList.add("ready");
      $("timerHint").textContent="RELEASE TO START";
      $("timerDisplay").textContent="0.00";
      holdReady=true;
    }
  });

  document.addEventListener("keyup",e=>{
    if(e.code!=="Space")return;
    if(timerState==="holding"&&holdReady){
      holdReady=false;
      if($("inspectionToggle").checked)beginInspection();
      else startRun();
    }
  });

  window.addEventListener("blur",()=>{
    if(timerState==="holding")resetTimer();
  });
}

function setupSettings(){
  $("accentColor").addEventListener("input",e=>{
    document.documentElement.style.setProperty("--accent",e.target.value);
    localStorage.setItem("rubicsAccent",e.ta
