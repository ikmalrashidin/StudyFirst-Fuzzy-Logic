'use strict';
/* Shared by index.html (home) and pages/app.html (prioritiser): variables, rule base, engine. */
/* =====================================================================
   1. LINGUISTIC VARIABLES
   ===================================================================== */
const INPUTS = {
  deadline:   { label:'Deadline',   icon:'⏰', hint:'days until due', min:0, max:14, step:0.5, dec:1, unit:'d',
    fmt:v=>v.toFixed(1)+' d',
    terms:{ Imminent:{mf:'trap',p:[0,0,1.0,2.5],c:'#f43f5e',label:'Imminent'},
            Soon:{mf:'tri',p:[1.5,4.0,7.0],c:'#fbbf24',label:'Soon'},
            Distant:{mf:'trap',p:[5.5,9.0,14,14],c:'#34d399',label:'Distant'} } },
  weightage:  { label:'Weightage',  icon:'🎯', hint:'% of final grade', min:0, max:50, step:1, dec:0, unit:'%',
    fmt:v=>v.toFixed(0)+'%',
    terms:{ Minor:{mf:'trap',p:[0,0,5,12],c:'#38bdf8',label:'Minor'},
            Moderate:{mf:'tri',p:[8,18,28],c:'#a78bfa',label:'Moderate'},
            Major:{mf:'trap',p:[22,32,50,50],c:'#f472b6',label:'Major'} } },
  progress:   { label:'Progress',   icon:'📈', hint:'% complete', min:0, max:100, step:5, dec:0, unit:'%',
    fmt:v=>v.toFixed(0)+'%',
    terms:{ BarelyStarted:{mf:'trap',p:[0,0,20,40],c:'#f43f5e',label:'Barely Started'},
            Halfway:{mf:'tri',p:[30,55,75],c:'#fbbf24',label:'Halfway'},
            NearlyDone:{mf:'trap',p:[65,85,100,100],c:'#34d399',label:'Nearly Done'} } },
  difficulty: { label:'Difficulty', icon:'🧠', hint:'1 = easy · 10 = brutal', min:1, max:10, step:0.5, dec:1, unit:'',
    fmt:v=>v.toFixed(1)+'/10',
    terms:{ Straightforward:{mf:'trap',p:[1,1,3,4.5],c:'#34d399',label:'Straightforward'},
            Challenging:{mf:'tri',p:[3.5,5.5,7.5],c:'#fbbf24',label:'Challenging'},
            Complex:{mf:'trap',p:[6.5,8.5,10,10],c:'#f43f5e',label:'Complex'} } }
};
const RAMP = ['#34d399','#facc15','#fb923c','#f43f5e'];
const OUTPUTS = {
  priorityScore:{ label:'Priority Score', short:'Priority', icon:'🔥', min:0, max:100, fmt:v=>v.toFixed(1), unit:'/100',
    terms:{ LowPriority:{mf:'trap',p:[0,0,20,35],c:RAMP[0],label:'Low Priority',e:'🌱'},
            ModeratePriority:{mf:'tri',p:[25,45,60],c:RAMP[1],label:'Moderate',e:'📘'},
            HighPriority:{mf:'tri',p:[50,70,85],c:RAMP[2],label:'High Priority',e:'⚡'},
            Critical:{mf:'trap',p:[75,90,100,100],c:RAMP[3],label:'Critical',e:'🔥'} } },
  studyBlock:{ label:'Daily Study Block', short:'Study Block', icon:'⏱️', min:0.5, max:6.0, fmt:v=>v.toFixed(1), unit:' h/day',
    terms:{ ShortBurst:{mf:'trap',p:[0.5,0.5,1.0,1.8],c:RAMP[0],label:'Short Burst',e:'☕'},
            StandardSession:{mf:'tri',p:[1.2,2.2,3.2],c:RAMP[1],label:'Standard Session',e:'📚'},
            DeepWorkSprint:{mf:'tri',p:[2.8,4.0,5.0],c:RAMP[2],label:'Deep-Work Sprint',e:'🎧'},
            AllOutCrunch:{mf:'trap',p:[4.5,5.5,6.0,6.0],c:RAMP[3],label:'All-Out Crunch',e:'🌋'} } },
  strategyMode:{ label:'Execution Strategy', short:'Strategy', icon:'🧭', min:0, max:100, fmt:v=>v.toFixed(1), unit:'',
    terms:{ LightPrep:{mf:'trap',p:[0,0,25,40],c:RAMP[0],label:'Light Prep & Outline',e:'🗺️',
              d:'Outline, gather sources and set milestones. No heavy lifting yet.'},
            SteadyMilestone:{mf:'tri',p:[30,50,70],c:RAMP[1],label:'Steady Milestone Pace',e:'🧱',
              d:'Work in planned chunks toward checkpoint milestones, one section per session.'},
            QuickFinish:{mf:'tri',p:[60,75,88],c:RAMP[2],label:'Quick Finish & Submit',e:'🏁',
              d:'Close it out: final pass against the rubric, proof-read, submit early.'},
            EmergencyTriage:{mf:'trap',p:[80,92,100,100],c:RAMP[3],label:'Emergency Triage',e:'🚨',
              d:'Skip polish. Build the minimum complete submission first, then improve it.'} } },
  lateRisk:{ label:'Late-Submission Risk', short:'Late Risk', icon:'⚠️', min:0, max:100, fmt:v=>v.toFixed(0), unit:'%',
    terms:{ Safe:{mf:'trap',p:[0,0,20,35],c:RAMP[0],label:'Safe',e:'🛡️',
              d:'Keep it safe by booking a fixed slot so it doesn\'t drift.'},
            WatchClosely:{mf:'tri',p:[25,45,65],c:RAMP[1],label:'Watch Closely',e:'👀',
              d:'Set a checkpoint within 48 h and draft the hardest section first.'},
            DangerZone:{mf:'tri',p:[55,75,88],c:RAMP[2],label:'Danger Zone',e:'⚠️',
              d:'Cut scope to the rubric essentials, ask your tutor any blocking questions today, and push low-ranked tasks back.'},
            ImminentMiss:{mf:'trap',p:[80,92,100,100],c:RAMP[3],label:'Imminent Miss',e:'⛔',
              d:'Submit a complete minimum version first. Check the extension/late-penalty policy now rather than after the deadline.'} } }
};

/* =====================================================================
   2. KNOWLEDGE BASE — 81 rules = full 3×3×3×3 grid, 3 groups (one per deadline term)
   Every rule names a term for all four inputs, so there are no wildcards or overlaps.
   Design principles:
   · Priority rises with a closer deadline, more weight, less progress, higher difficulty.
     Distant is capped at Moderate; Imminent + Nearly Done is a High-priority quick win.
   · Study block grows with work left (progress + difficulty), nudged by deadline.
   · Strategy: Nearly Done → Quick Finish; urgent unstarted → Emergency Triage;
     distant low-priority → Light Prep; otherwise Steady Milestone.
   · Late risk depends only on deadline, progress and difficulty (not weightage).
   Consequent code: "Priority Block Strategy Risk"
   P: L/M/H/C · B: S(hort)/T(standard)/D(eep)/A(ll-out) · S: L/S/Q/E · R: S/W/D/M
   ===================================================================== */
const PR={L:'LowPriority',M:'ModeratePriority',H:'HighPriority',C:'Critical'};
const SB={S:'ShortBurst',T:'StandardSession',D:'DeepWorkSprint',A:'AllOutCrunch'};
const SM={L:'LightPrep',S:'SteadyMilestone',Q:'QuickFinish',E:'EmergencyTriage'};
const LR={S:'Safe',W:'WatchClosely',D:'DangerZone',M:'ImminentMiss'};
function R(group, ant, code, why){
  const [p,b,s,r] = code.split(' ');
  return { group, if:ant, then:{ priorityScore:PR[p], studyBlock:SB[b], strategyMode:SM[s], lateRisk:LR[r] }, why };
}
const GROUPS = {
  A:{name:'Group A', title:'Imminent Deadline', desc:'All 27 Weightage × Progress × Difficulty combinations for Imminent deadlines. Unfinished work is High or Critical, urgent unstarted work gets Emergency Triage, and nearly-done tasks are High-priority quick wins.'},
  B:{name:'Group B', title:'Soon Deadline', desc:'All 27 combinations for Soon deadlines. Priority ranges from Low to Critical, so a 30% Major project at 15% progress ranks above a 5% quiz that is 85% done.'},
  C:{name:'Group C', title:'Distant Deadline', desc:'All 27 combinations for Distant deadlines. Priority is capped at Moderate to avoid false alarms: large projects get Steady Milestone and small ones get Light Prep.'}
};
const FUZZY_RULES = [
  // ---- Group A: Imminent deadline
  R('A',{deadline:'Imminent',weightage:'Major',progress:'BarelyStarted',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'BarelyStarted',difficulty:'Challenging'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'BarelyStarted',difficulty:'Straightforward'},'C D E D','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'Halfway',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'Halfway',difficulty:'Challenging'},'C D Q D','Big, unfinished and close: top of the queue.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'Halfway',difficulty:'Straightforward'},'C T Q W','Big, unfinished and close: top of the queue.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'NearlyDone',difficulty:'Complex'},'H D Q D','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'NearlyDone',difficulty:'Challenging'},'H T Q W','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Major',progress:'NearlyDone',difficulty:'Straightforward'},'H S Q S','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Challenging'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Straightforward'},'C D E D','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'Halfway',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'Halfway',difficulty:'Challenging'},'C D Q D','Big, unfinished and close: top of the queue.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'Halfway',difficulty:'Straightforward'},'H T Q W','Real work left with limited time: give it a deep session.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'NearlyDone',difficulty:'Complex'},'H D Q D','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'NearlyDone',difficulty:'Challenging'},'H T Q W','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Moderate',progress:'NearlyDone',difficulty:'Straightforward'},'H S Q S','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'BarelyStarted',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'BarelyStarted',difficulty:'Challenging'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'BarelyStarted',difficulty:'Straightforward'},'H D E D','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'Halfway',difficulty:'Complex'},'C A E M','Urgent and far from done: build a minimum complete submission first.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'Halfway',difficulty:'Challenging'},'H D Q D','Real work left with limited time: give it a deep session.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'Halfway',difficulty:'Straightforward'},'H T Q W','Real work left with limited time: give it a deep session.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'NearlyDone',difficulty:'Complex'},'H D Q D','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'NearlyDone',difficulty:'Challenging'},'H T Q W','Quick win: nearly done with the deadline close, so finish and submit.'),
  R('A',{deadline:'Imminent',weightage:'Minor',progress:'NearlyDone',difficulty:'Straightforward'},'H S Q S','Quick win: nearly done with the deadline close, so finish and submit.'),
  // ---- Group B: Soon deadline
  R('B',{deadline:'Soon',weightage:'Major',progress:'BarelyStarted',difficulty:'Complex'},'C A E D','Urgent and far from done: build a minimum complete submission first.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'BarelyStarted',difficulty:'Challenging'},'C D E D','Urgent and far from done: build a minimum complete submission first.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'BarelyStarted',difficulty:'Straightforward'},'H T S W','Real work left with limited time: give it a deep session.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'Halfway',difficulty:'Complex'},'C D E D','Urgent and far from done: build a minimum complete submission first.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'Halfway',difficulty:'Challenging'},'H T S W','Real work left with limited time: give it a deep session.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'Halfway',difficulty:'Straightforward'},'M S S S','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'NearlyDone',difficulty:'Complex'},'H T Q W','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'NearlyDone',difficulty:'Challenging'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Major',progress:'NearlyDone',difficulty:'Straightforward'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Complex'},'C A E D','Urgent and far from done: build a minimum complete submission first.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Challenging'},'H D S D','Real work left with limited time: give it a deep session.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Straightforward'},'M T S W','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'Halfway',difficulty:'Complex'},'H D S D','Real work left with limited time: give it a deep session.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'Halfway',difficulty:'Challenging'},'M T S W','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'Halfway',difficulty:'Straightforward'},'M S S S','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'NearlyDone',difficulty:'Complex'},'M T Q W','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'NearlyDone',difficulty:'Challenging'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Moderate',progress:'NearlyDone',difficulty:'Straightforward'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'BarelyStarted',difficulty:'Complex'},'H A S D','Real work left with limited time: give it a deep session.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'BarelyStarted',difficulty:'Challenging'},'M D S D','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'BarelyStarted',difficulty:'Straightforward'},'M T S W','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'Halfway',difficulty:'Complex'},'M D S D','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'Halfway',difficulty:'Challenging'},'M T S W','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'Halfway',difficulty:'Straightforward'},'M S S S','Some runway left: keep a steady milestone pace.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'NearlyDone',difficulty:'Complex'},'M T Q W','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'NearlyDone',difficulty:'Challenging'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('B',{deadline:'Soon',weightage:'Minor',progress:'NearlyDone',difficulty:'Straightforward'},'L S Q S','Nearly done: close it out early and free up time.'),
  // ---- Group C: Distant deadline
  R('C',{deadline:'Distant',weightage:'Major',progress:'BarelyStarted',difficulty:'Complex'},'M D S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'BarelyStarted',difficulty:'Challenging'},'M T S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'BarelyStarted',difficulty:'Straightforward'},'M S S S','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'Halfway',difficulty:'Complex'},'M T S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'Halfway',difficulty:'Challenging'},'M S S S','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'Halfway',difficulty:'Straightforward'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'NearlyDone',difficulty:'Complex'},'M S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'NearlyDone',difficulty:'Challenging'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Major',progress:'NearlyDone',difficulty:'Straightforward'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Complex'},'M D S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Challenging'},'M T S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'BarelyStarted',difficulty:'Straightforward'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'Halfway',difficulty:'Complex'},'M T S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'Halfway',difficulty:'Challenging'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'Halfway',difficulty:'Straightforward'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'NearlyDone',difficulty:'Complex'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'NearlyDone',difficulty:'Challenging'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Moderate',progress:'NearlyDone',difficulty:'Straightforward'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'BarelyStarted',difficulty:'Complex'},'M D S W','Far off but substantial: start laying milestones early.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'BarelyStarted',difficulty:'Challenging'},'L T L W','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'BarelyStarted',difficulty:'Straightforward'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'Halfway',difficulty:'Complex'},'L T L W','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'Halfway',difficulty:'Challenging'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'Halfway',difficulty:'Straightforward'},'L S L S','Far off and low stakes: outline it, no false alarm.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'NearlyDone',difficulty:'Complex'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'NearlyDone',difficulty:'Challenging'},'L S Q S','Nearly done: close it out early and free up time.'),
  R('C',{deadline:'Distant',weightage:'Minor',progress:'NearlyDone',difficulty:'Straightforward'},'L S Q S','Nearly done: close it out early and free up time.')
].map((r,i)=>({id:i+1, ...r}));

/* =====================================================================
   3. MAMDANI FUZZY ENGINE
   ===================================================================== */
class MamdaniFuzzyEngine {
  constructor(inputs, outputs, rules, resolution = 100){
    this.inputs = inputs; this.outputs = outputs; this.rules = rules; this.N = resolution;
    this.grid = {}; this.samples = {};
    for (const [k, v] of Object.entries(outputs)){
      const dx = (v.max - v.min) / this.N, xs = new Float64Array(this.N);
      for (let i = 0; i < this.N; i++) xs[i] = v.min + (i + 0.5) * dx;   // midpoint sampling
      this.grid[k] = xs; this.samples[k] = {};
      for (const [t, def] of Object.entries(v.terms)){
        const s = new Float64Array(this.N);
        for (let i = 0; i < this.N; i++) s[i] = this.membership(def, xs[i]);
        this.samples[k][t] = s;
      }
    }
  }
  static trimf(x, [a, b, c]){
    if (x < a || x > c) return 0;
    if (x === b) return 1;
    if (x < b) return a === b ? 1 : (x - a) / (b - a);
    return c === b ? 1 : (c - x) / (c - b);
  }
  static trapmf(x, [a, b, c, d]){
    if (x < a || x > d) return 0;
    if (x >= b && x <= c) return 1;               // plateau (incl. shoulders a===b / c===d)
    if (x < b) return a === b ? 1 : (x - a) / (b - a);
    return d === c ? 1 : (d - x) / (d - c);
  }
  membership(def, x){ return def.mf === 'tri' ? MamdaniFuzzyEngine.trimf(x, def.p) : MamdaniFuzzyEngine.trapmf(x, def.p); }
  /* ① Fuzzification */
  fuzzify(crisp){
    const out = {};
    for (const [k, v] of Object.entries(this.inputs)){
      out[k] = {};
      for (const [t, def] of Object.entries(v.terms)) out[k][t] = this.membership(def, crisp[k]);
    }
    return out;
  }
  /* ② Rule evaluation: α = min over non-wildcard antecedents */
  fire(fz){
    return this.rules.map(rule => {
      const degs = [];
      for (const [k, t] of Object.entries(rule.if)) if (t != null) degs.push(fz[k][t]);
      return { rule, alpha: degs.length ? Math.min(...degs) : 0 };
    });
  }
  /* ③ Implication (min-clip) + ④ Aggregation (max) */
  aggregate(firings, outKey){
    const N = this.N, agg = new Float64Array(N), S = this.samples[outKey];
    for (const f of firings){
      if (f.alpha <= 0) continue;
      const s = S[f.rule.then[outKey]];
      for (let i = 0; i < N; i++){ const clipped = Math.min(f.alpha, s[i]); if (clipped > agg[i]) agg[i] = clipped; }
    }
    return agg;
  }
  /* ⑤ Centroid defuzzification */
  defuzzify(xs, agg, fallback){
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++){ num += xs[i] * agg[i]; den += agg[i]; }
    return den > 0 ? num / den : fallback;
  }
  evaluate(crisp){
    const fuzzified = this.fuzzify(crisp);
    const firings = this.fire(fuzzified);
    const outputs = {};
    for (const [k, v] of Object.entries(this.outputs)){
      const xs = this.grid[k], agg = this.aggregate(firings, k);
      const x = this.defuzzify(xs, agg, (v.min + v.max) / 2);
      const levels = {}, degAt = {};
      for (const t of Object.keys(v.terms)){ levels[t] = 0; degAt[t] = this.membership(v.terms[t], x); }
      for (const f of firings) if (f.alpha > levels[f.rule.then[k]]) levels[f.rule.then[k]] = f.alpha;
      let winner = null, best = -1;
      for (const t of Object.keys(v.terms)){
        const score = degAt[t] + levels[t] * 1e-3;     // tie-break by clip level
        if (score > best){ best = score; winner = t; }
      }
      outputs[k] = { xs, agg, crisp:x, levels, degAt, winner, area: agg.reduce((a,b)=>a+b,0) };
    }
    return { crisp, fuzzified, firings, outputs };
  }
  /* Fast, mathematically identical path for one output (used by the decision surface):
     max_r min(α_r, μ_t(x)) over rules sharing term t == min(max_r α_r, μ_t(x)). */
  quickCrisp(crisp, outKey){
    const fz = this.fuzzify(crisp), levels = {};
    for (const rule of this.rules){
      let a = 1;
      for (const k in rule.if){ const t = rule.if[k]; if (t != null){ const m = fz[k][t]; if (m < a) a = m; } }
      const t = rule.then[outKey];
      if (a > (levels[t] || 0)) levels[t] = a;
    }
    const xs = this.grid[outKey], S = this.samples[outKey];
    let num = 0, den = 0;
    for (let i = 0; i < this.N; i++){
      let m = 0;
      for (const t in levels){ const c = Math.min(levels[t], S[t][i]); if (c > m) m = c; }
      num += xs[i] * m; den += m;
    }
    const v = this.outputs[outKey];
    return den > 0 ? num / den : (v.min + v.max) / 2;
  }
}
