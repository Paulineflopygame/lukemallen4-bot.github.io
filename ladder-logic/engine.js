/* Ladder Logic PLC engine: program format, scan, and the commissioning test runner.
   Shared by the game page and the offline level checker. */
(function (root) {
  const COLS = 4;              // condition boxes per row; the output box is extra (was 5, see fitCols)
  const MAX_BRANCH_ROWS = 2;
  const MAX_RUNGS = 12;

  const CMP = { GRT: (a, b) => a > b, LES: (a, b) => a < b, GEQ: (a, b) => a >= b, LEQ: (a, b) => a <= b, EQU: (a, b) => a === b, NEQ: (a, b) => a !== b };
  const CMP_SYM = { GRT: '>', LES: '<', GEQ: '≥', LEQ: '≤', EQU: '=', NEQ: '≠' };
  const MATH = { MOV: 1, ADD: 1, SUB: 1 };
  const FIFO = { FFL: 1, FFU: 1 };
  const DATA_OUT = { MOV: 1, ADD: 1, SUB: 1, FFL: 1, FFU: 1 };
  const COND_OPS = ['XIC', 'XIO', 'ONS', 'GRT', 'LES', 'GEQ', 'LEQ', 'EQU', 'NEQ'];
  const OUT_OPS = ['OTE', 'OTL', 'OTU', 'TON', 'CTU', 'RES', 'MOV', 'ADD', 'SUB', 'FFL', 'FFU'];
  // Which operand fields each data instruction has. 'n' = tag or number, 'd' = integer destination tag.
  const FIELDS = { MOV: [['a', 'n', 'Source'], ['dest', 'd', 'Destination']], ADD: [['a', 'n', 'Source A'], ['b', 'n', 'Source B'], ['dest', 'd', 'Destination']], SUB: [['a', 'n', 'Source A'], ['b', 'n', 'Source B'], ['dest', 'd', 'Destination']] };
  Object.keys(CMP).forEach(k => { FIELDS[k] = [['a', 'n', 'Source A'], ['b', 'n', 'Source B']]; });
  // 'f' = a FIFO tag
  FIELDS.FFL = [['a', 'n', 'Source (what to load)'], ['fifo', 'f', 'FIFO']];
  FIELDS.FFU = [['fifo', 'f', 'FIFO'], ['dest', 'd', 'Destination (where it unloads to)']];

  function blankRung() { return { m: Array(COLS).fill(null), b: [], o: null }; }

  const operand = s => (s != null && s !== '' && isFinite(Number(s))) ? Number(s) : s;
  // 'XIC Start_PB' / 'TON Fan_Delay 3' / 'GRT Tank_Level 80' / 'ADD Total 1 Total' / 'MOV 0 Total' / 'WIRE'
  function parseIns(s) {
    if (!s) return null;
    if (typeof s === 'object') return Object.assign({}, s);
    const p = String(s).trim().split(/\s+/);
    if (p[0] === 'WIRE') return { op: 'WIRE' };
    if (CMP[p[0]]) return { op: p[0], a: operand(p[1]), b: operand(p[2]) };
    if (p[0] === 'MOV') return { op: 'MOV', a: operand(p[1]), dest: p[2] };
    if (p[0] === 'FFL') return { op: 'FFL', a: operand(p[1]), fifo: p[2] };
    if (p[0] === 'FFU') return { op: 'FFU', fifo: p[1], dest: p[2] };
    if (p[0] === 'ADD' || p[0] === 'SUB') return { op: p[0], a: operand(p[1]), b: operand(p[2]), dest: p[3] };
    const ins = { op: p[0], tag: p[1] };
    if (p[0] === 'TON' || p[0] === 'CTU') ins.pre = Number(p[2]) || 1;
    return ins;
  }
  function row(arr) { const r = Array(COLS).fill(null); (arr || []).forEach((s, i) => { if (i < COLS) r[i] = parseIns(s); }); return r; }
  function fromSpec(spec) {
    if (!spec || !spec.length) return [blankRung()];
    return spec.map(r => ({ m: row(r.m), b: (r.b || []).map(row), o: parseIns(r.o) }));
  }
  function clone(p) { return JSON.parse(JSON.stringify(p)); }

  // Programs saved when rungs had 5 boxes: squeeze each rung down to COLS boxes by removing a
  // column that is empty on every row (and doesn't join two branch pieces). Returns true if it all fit.
  function fitCols(prog) {
    let ok = true;
    prog.forEach(r => {
      const rows = [r.m].concat(r.b);
      while (r.m.length > COLS) {
        const last = r.m.length - 1;
        let j = -1;
        for (let c = last; c >= 0; c--) {
          const empty = rows.every(rw => !rw[c]);
          const joins = r.b.some(rw => c > 0 && c < last && rw[c - 1] && rw[c + 1]);
          if (empty && !joins) { j = c; break; }
        }
        if (j < 0) { ok = false; rows.forEach(rw => rw.splice(COLS)); break; }
        rows.forEach(rw => rw.splice(j, 1));
      }
      rows.forEach(rw => { while (rw.length < COLS) rw.push(null); });
    });
    return ok;
  }

  function countIns(prog) {
    let n = 0;
    prog.forEach(r => {
      r.m.forEach(c => { if (c && c.op !== 'WIRE') n++; });
      r.b.forEach(b => b.forEach(c => { if (c && c.op !== 'WIRE') n++; }));
      if (r.o) n++;
    });
    return n;
  }

  // Contiguous runs of filled boxes on a branch row = one parallel branch each.
  function segments(r) {
    const segs = [];
    r.b.forEach((rw, ri) => {
      let s = -1;
      for (let c = 0; c <= COLS; c++) {
        const has = c < COLS && rw[c];
        if (has && s < 0) s = c;
        if (!has && s >= 0) { segs.push({ ri, s, e: c - 1 }); s = -1; }
      }
    });
    return segs;
  }

  const INT_MAX = 32767, INT_MIN = -32768;   // 16-bit INT, like a real HMI register
  const wrap = v => { v = Math.trunc(v); if (v > INT_MAX) return INT_MAX; if (v < INT_MIN) return INT_MIN; return v; };

  /* Moving-box sorter. Positions are 0..100 along the belt; a box covers [pos - len, pos].
     cfg: { motor, speed, len, gap, scanner: { at, eye, lane }, lanes: [{ n, at, eye, divert, full }], end: { at, eye } } */
  class Sorter {
    constructor(cfg) {
      this.c = Object.assign({ speed: 25, len: 6, gap: 10 }, cfg);
      this.boxes = []; this.queue = []; this.done = []; this.next = 1; this.t = 0;
      this.tags = new Set([this.c.scanner && this.c.scanner.eye, this.c.scanner && this.c.scanner.lane, this.c.end && this.c.end.eye].concat(this.c.lanes.map(l => l.eye)).filter(Boolean));
    }
    drives(tag) { return this.tags.has(tag); }
    // expected destination for a box with this lane number
    expectFor(lane) { return this.c.lanes.some(l => l.n === lane) ? lane : 'end'; }
    feed(e) {
      const b = typeof e === 'number' ? { lane: e } : Object.assign({}, e);
      b.id = this.next++; if (b.expect === undefined) b.expect = this.expectFor(b.lane);
      b.cov = {}; this.queue.push(b); return b;
    }
    covers(b, at) { return b.pos - this.c.len <= at && b.pos >= at; }
    step(plc, dt) {
      this.t += dt;
      const run = !!plc.bits[this.c.motor];
      if (run) {
        const d = this.c.speed * dt / 1000;
        this.boxes.forEach(b => { b.pos += d; });
        const last = this.boxes[this.boxes.length - 1];
        if (this.queue.length && (!last || last.pos - this.c.len >= this.c.gap)) { const b = this.queue.shift(); b.pos = 0; this.boxes.push(b); }
      }
      // a divert that is ON while a box sits on its eye pushes that box down the lane
      for (const l of this.c.lanes) {
        if (!plc.bits[l.divert]) continue;
        for (const b of this.boxes) if (!b.dest && this.covers(b, l.at)) b.dest = l.n;
      }
      for (const b of this.boxes) if (!b.dest && b.pos - this.c.len >= (this.c.endAt || 100)) b.dest = 'end';
      const gone = this.boxes.filter(b => b.dest); if (gone.length) { this.done.push(...gone); this.boxes = this.boxes.filter(b => !b.dest); }
    }
    eyeAt(at, tag) {
      for (const b of this.boxes) {
        if (!this.covers(b, at)) { delete b.cov[tag]; continue; }
        if (b.cov[tag] == null) b.cov[tag] = this.t;
        const since = this.t - b.cov[tag];
        // shiny boxes glint for the first 120 ms on lane eyes: the eye chatters
        if (b.shiny && tag !== (this.c.scanner && this.c.scanner.eye) && since < 120 && Math.floor(since / 20) % 2 === 1) return false;
        return true;
      }
      return false;
    }
    read(plc, tag) {
      const sc = this.c.scanner;
      if (sc && tag === sc.lane) { const b = this.boxes.find(x => this.covers(x, sc.at)); plc.ints[tag] = b ? b.lane : 0; return; }
      if (sc && tag === sc.eye) { plc.bits[tag] = this.eyeAt(sc.at, tag); return; }
      if (this.c.end && tag === this.c.end.eye) { plc.bits[tag] = this.eyeAt(this.c.end.at, tag); return; }
      const l = this.c.lanes.find(x => x.eye === tag); if (l) plc.bits[tag] = this.eyeAt(l.at, tag);
    }
    idle() { return !this.queue.length && !this.boxes.length; }
  }

  class PLC {
    constructor(io) {
      this.io = io;
      this.phys = {}; this.cut = {}; this.bits = {}; this.tm = {}; this.ct = {}; this.ints = {}; this.ana = {}; this.beat = {}; this.ff = {}; this.t = 0;
      (io.fifos || []).forEach(f => { this.ff[f.tag] = { len: f.len || 8, q: [], en: false, eu: false }; });
      this.sorter = io.sorter ? new Sorter(io.sorter) : null;
      (io.in || []).forEach(i => {
        if (i.kind === 'gauge') { this.ana[i.tag] = i.start || 0; this.ints[i.tag] = Math.round(this.ana[i.tag]); }
        else if (i.kind === 'num') { this.phys[i.tag] = i.start || 0; this.ints[i.tag] = i.start || 0; }
        else if (i.kind === 'scan') { this.ints[i.tag] = 0; }
        else { this.phys[i.tag] = 0; this.bits[i.tag] = false; }
      });
      (io.out || []).forEach(o => { this.bits[o.tag] = false; });
      (io.bits || []).forEach(b => { this.bits[b] = false; });
      (io.ints || []).forEach(x => { this.ints[x.tag] = x.start || 0; });
      (io.timers || []).forEach(n => { this.tm[n] = { pre: 0, acc: 0, en: false, tt: false, dn: false }; });
      (io.counters || []).forEach(n => { this.ct[n] = { pre: 0, acc: 0, cu: false, dn: false }; });
    }
    get(tag) {
      if (!tag) return false;
      const d = tag.indexOf('.');
      if (d > 0) {
        const f = this.ff[tag.slice(0, d)];
        if (f) { const m = tag.slice(d + 1).toUpperCase(); return m === 'EM' ? f.q.length === 0 : m === 'DN' ? f.q.length >= f.len : false; }
        const o = this.tm[tag.slice(0, d)] || this.ct[tag.slice(0, d)];
        return !!(o && o[tag.slice(d + 1).toLowerCase()]);
      }
      return !!this.bits[tag];
    }
    // Numeric value of an operand: a number, an integer tag, an analog input, or Counter.ACC / .PRE
    val(x) {
      if (typeof x === 'number') return x;
      if (x == null) return 0;
      if (x in this.ints) return this.ints[x];
      const d = x.indexOf('.');
      if (d > 0) {
        const f = this.ff[x.slice(0, d)];
        if (f && x.slice(d + 1).toUpperCase() === 'POS') return f.q.length;
        const o = this.ct[x.slice(0, d)] || this.tm[x.slice(0, d)];
        const m = x.slice(d + 1).toLowerCase();
        if (o && (m === 'acc' || m === 'pre')) return o[m];
      }
      return 0;
    }
    readInputs(dt) {
      const so = this.sorter;
      if (so) so.step(this, dt);
      (this.io.in || []).forEach(i => {
        if (so && so.drives(i.tag)) { so.read(this, i.tag); return; }
        if (i.kind === 'gauge') {
          // simple process model: base rate plus whatever outputs are on, units per second
          let r = i.rate || 0;
          Object.keys(i.by || {}).forEach(o => { if (this.bits[o]) r += i.by[o]; });
          const lo = i.min ?? 0, hi = i.max ?? 100;
          this.ana[i.tag] = Math.min(hi, Math.max(lo, this.ana[i.tag] + r * dt / 1000));
          this.ints[i.tag] = Math.round(this.ana[i.tag]);
          return;
        }
        if (i.kind === 'num') { this.ints[i.tag] = Math.trunc(this.phys[i.tag] || 0); return; }
        if (i.kind === 'beat') {
          // heartbeat from another system: flips every period ms. "Cut" = the link died and it sticks where it was.
          if (!this.cut[i.tag]) { this.beat[i.tag] = (this.beat[i.tag] || 0) + dt; if (this.beat[i.tag] >= (i.period || 1000)) { this.beat[i.tag] = 0; this.phys[i.tag] = this.phys[i.tag] ? 0 : 1; } }
          this.bits[i.tag] = !!this.phys[i.tag];
          return;
        }
        const p = !!this.phys[i.tag];
        // N.C. devices (stop buttons, E-stops) send ON until someone pushes them
        this.bits[i.tag] = this.cut[i.tag] ? false : ((i.kind === 'pbnc' || i.kind === 'estop') ? !p : p);
      });
    }
    // Is this condition instruction true? (ONS is handled in step(), it depends on power flow.)
    cond(c) {
      if (!c || c.op === 'WIRE') return true;
      if (CMP[c.op]) return CMP[c.op](this.val(c.a), this.val(c.b));
      if (c.op === 'ONS') return !this.bits[c.tag];
      const v = this.get(c.tag);
      return c.op === 'XIO' ? !v : v;
    }
    step(c, pin) {
      if (c && c.op === 'ONS') {
        const was = !!this.bits[c.tag];
        if (c.tag) this.bits[c.tag] = pin;
        return pin && !was;
      }
      return pin && this.cond(c);
    }
    evalRung(r) {
      const n = Array(COLS + 1).fill(false); n[0] = true;
      const segs = segments(r);
      const mainPass = [], brPass = r.b.map(() => Array(COLS).fill(false));
      for (let k = 1; k <= COLS; k++) {
        const c = k - 1;
        mainPass[c] = this.step(r.m[c], n[c]);
        let v = mainPass[c];
        for (const sg of segs) {
          if (sg.e + 1 !== k) continue;
          let p = n[sg.s];
          for (let j = sg.s; j <= sg.e; j++) { p = this.step(r.b[sg.ri][j], p); brPass[sg.ri][j] = p; }
          sg.pass = p; v = v || p;
        }
        n[k] = v;
      }
      return { n, mainPass, brPass, segs, out: n[COLS] };
    }
    exec(o, rin, dt) {
      if (!o) return;
      if (FIFO[o.op]) {
        // FFL / FFU act once on each false-to-true transition of the rung, like the real ones
        const f = this.ff[o.fifo]; if (!f) return;
        if (o.op === 'FFL') { if (rin && !f.en && f.q.length < f.len) f.q.push(this.val(o.a)); f.en = rin; }
        else { if (rin && !f.eu) { const v = f.q.length ? f.q.shift() : 0; if (o.dest in this.ints) this.ints[o.dest] = v; } f.eu = rin; }
        return;
      }
      if (MATH[o.op]) {
        if (!rin || !o.dest || !(o.dest in this.ints)) return;
        const a = this.val(o.a), b = this.val(o.b);
        this.ints[o.dest] = wrap(o.op === 'MOV' ? a : o.op === 'ADD' ? a + b : a - b);
        return;
      }
      if (!o.tag) return;
      switch (o.op) {
        case 'OTE': this.bits[o.tag] = rin; break;
        case 'OTL': if (rin) this.bits[o.tag] = true; break;
        case 'OTU': if (rin) this.bits[o.tag] = false; break;
        case 'TON': {
          const t = this.tm[o.tag]; if (!t) break;
          t.pre = Math.round((Number(o.pre) || 0) * 1000);
          if (rin) { t.en = true; if (t.acc < t.pre) t.acc = Math.min(t.pre, t.acc + dt); t.dn = t.acc >= t.pre; t.tt = !t.dn; }
          else { t.en = t.tt = t.dn = false; t.acc = 0; }
          break;
        }
        case 'CTU': {
          const k = this.ct[o.tag]; if (!k) break;
          k.pre = Math.round(Number(o.pre) || 0);
          if (rin && !k.cu) k.acc++;
          k.cu = rin; k.dn = k.acc >= k.pre;
          break;
        }
        case 'RES':
          if (rin) {
            const t = this.tm[o.tag]; if (t) { t.acc = 0; t.dn = t.tt = false; }
            const k = this.ct[o.tag]; if (k) { k.acc = 0; k.dn = false; }
            const f = this.ff[o.tag]; if (f) f.q = [];
          }
          break;
      }
    }
    // Power comes back: the pre-scan clears every OTE and TON (like a real controller).
    // OTL bits, counters and integers keep their values. That is the whole lesson.
    powerUp(prog) {
      const each = c => { if (c && c.op === 'ONS' && c.tag) this.bits[c.tag] = false; };
      prog.forEach(r => {
        r.m.forEach(each); r.b.forEach(rw => rw.forEach(each));
        const o = r.o; if (!o) return;
        if (o.op === 'OTE' && o.tag) this.bits[o.tag] = false;
        if (o.op === 'TON' && this.tm[o.tag]) Object.assign(this.tm[o.tag], { acc: 0, en: false, tt: false, dn: false });
      });
    }
    // One scan: read inputs, solve every rung top to bottom. Returns per-rung state for display.
    scan(prog, dt) {
      this.readInputs(dt);
      const st = prog.map(r => { const e = this.evalRung(r); this.exec(r.o, e.out, dt); return e; });
      this.t += dt;
      return st;
    }
  }

  // Run the commissioning script. Returns { pass, steps: [{ok, msg, got}] }
  function runTests(level, prog, scanMs) {
    const dt = scanMs || 10;
    const plc = new PLC(level.io);
    const run = ms => { for (let t = 0; t < ms; t += dt) plc.scan(prog, dt); };
    const log = [];
    const all = (level.io.out || []).concat(level.io.in || [], level.io.ints || []);
    const name = tag => { const io = all.find(x => x.tag === tag); return io ? io.label : tag; };
    const fail = (msg, got) => { log.push({ ok: false, msg, got }); return { pass: false, steps: log }; };
    run(dt);
    for (const s of level.tests) {
      const [k, a, b, c, d, e] = s;
      if (k === 'wait') run(a);
      else if (k === 'press') plc.phys[a] = 1;
      else if (k === 'release') plc.phys[a] = 0;
      else if (k === 'set') plc.phys[a] = b ? 1 : 0;
      else if (k === 'cut') plc.cut[a] = 1;
      else if (k === 'setN') plc.phys[a] = b;
      else if (k === 'uncut') plc.cut[a] = 0;
      else if (k === 'feed') { plc.sorter.done = []; a.forEach(x => plc.sorter.feed(x)); }
      else if (k === 'sortrun') {
        // a = max ms, b = msg: run until every fed box has landed, then check where each one went
        const so = plc.sorter; let t = 0;
        while (!so.idle() && t < a) { plc.scan(prog, dt); t += dt; }
        run(300);
        const where = d => d === 'end' ? 'the end of the sorter' : 'lane ' + d;
        const want = d => d === 'end' ? 'the end' : 'lane ' + d;
        if (!so.idle()) {
          const stuck = so.boxes[0] || so.queue[0];
          return fail(b, 'box #' + stuck.id + ' (for ' + want(stuck.expect) + ') never got there' + (plc.bits[so.c.motor] ? '' : '. The sorter belt is stopped'));
        }
        const bad = so.done.slice().sort((x, y) => x.id - y.id).find(x => x.dest !== x.expect);
        if (bad) return fail(b, 'box #' + bad.id + ' (for ' + want(bad.expect) + ') went to ' + where(bad.dest));
        log.push({ ok: true, msg: b });
      }
      else if (k === 'chatter') { for (let t = 0; t < b; t += c) { plc.phys[a] = plc.phys[a] ? 0 : 1; run(c); } plc.phys[a] = d ? 1 : 0; }
      else if (k === 'power') { plc.powerUp(prog); }
      else if (k === 'tap') { for (let i = 0; i < (b || 1); i++) { plc.phys[a] = 1; run(150); plc.phys[a] = 0; run(150); } }
      else if (k === 'expect') {
        const bad = Object.keys(a).filter(t => plc.get(t) !== !!a[t]);
        if (bad.length) return fail(b, bad.map(t => name(t) + ' was ' + (plc.get(t) ? 'ON' : 'OFF')).join(', '));
        log.push({ ok: true, msg: b });
      } else if (k === 'expectN') {
        // a = {tag: value} ; numbers on the panel must match exactly
        const bad = Object.keys(a).filter(t => plc.val(t) !== a[t]);
        if (bad.length) return fail(b, bad.map(t => name(t) + ' showed ' + plc.val(t).toLocaleString()).join(', '));
        log.push({ ok: true, msg: b });
      } else if (k === 'between') {
        // a=tag b=lo c=hi d=ms e=msg : value must stay inside lo..hi the whole time
        let lo = Infinity, hi = -Infinity;
        for (let t = 0; t < d; t += dt) { plc.scan(prog, dt); const v = plc.val(a); lo = Math.min(lo, v); hi = Math.max(hi, v); }
        if (lo < b || hi > c) return fail(e, name(a) + ' went ' + (lo < b ? 'down to ' + lo : 'up to ' + hi));
        log.push({ ok: true, msg: e });
      } else if (k === 'flash') {
        // a=tag b=ms c=min d=max e=msg: record on/off runs, ignore the first (partial) one
        const runs = []; let cur = plc.get(a), len = 0;
        for (let t = 0; t < b; t += dt) { plc.scan(prog, dt); const v = plc.get(a); if (v === cur) len += dt; else { runs.push({ v: cur, len }); cur = v; len = dt; } }
        const full = runs.slice(1);
        const ons = full.filter(r => r.v), offs = full.filter(r => !r.v);
        let got = '';
        if (ons.length < 2 || offs.length < 2) got = name(a) + (full.length ? ' only changed ' + runs.length + ' times' : (cur ? ' stayed ON' : ' stayed OFF'));
        else {
          const badRun = full.find(r => r.len < c || r.len > d);
          if (badRun) got = name(a) + ' was ' + (badRun.v ? 'on' : 'off') + ' for ' + (badRun.len / 1000).toFixed(1) + ' s';
        }
        if (got) return fail(e, got);
        log.push({ ok: true, msg: e });
      }
    }
    return { pass: true, steps: log };
  }

  root.LL = { COLS, MAX_BRANCH_ROWS, MAX_RUNGS, COND_OPS, OUT_OPS, CMP, CMP_SYM, MATH, FIFO, DATA_OUT, FIELDS, Sorter, fitCols, blankRung, parseIns, fromSpec, clone, countIns, segments, PLC, runTests };
})(typeof window !== 'undefined' ? window : globalThis);
