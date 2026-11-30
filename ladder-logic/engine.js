/* Ladder Logic PLC engine: program format, scan, and the commissioning test runner.
   Shared by the game page and the offline level checker. */
(function (root) {
  const COLS = 5;              // condition boxes per row; the output box is extra
  const MAX_BRANCH_ROWS = 2;
  const MAX_RUNGS = 12;

  const COND_OPS = ['XIC', 'XIO'];
  const OUT_OPS = ['OTE', 'OTL', 'OTU', 'TON', 'CTU', 'RES'];

  function blankRung() { return { m: Array(COLS).fill(null), b: [], o: null }; }

  // 'XIC Start_PB' / 'TON Fan_Delay 3' / 'WIRE' -> instruction object
  function parseIns(s) {
    if (!s) return null;
    if (typeof s === 'object') return Object.assign({}, s);
    const p = String(s).trim().split(/\s+/);
    if (p[0] === 'WIRE') return { op: 'WIRE' };
    const ins = { op: p[0], tag: p[1] };
    if (p[0] === 'TON' || p[0] === 'CTU') ins.pre = Number(p[2]) || (p[0] === 'TON' ? 1 : 1);
    return ins;
  }
  function row(arr) { const r = Array(COLS).fill(null); (arr || []).forEach((s, i) => { if (i < COLS) r[i] = parseIns(s); }); return r; }
  function fromSpec(spec) {
    if (!spec || !spec.length) return [blankRung()];
    return spec.map(r => ({ m: row(r.m), b: (r.b || []).map(row), o: parseIns(r.o) }));
  }
  function clone(p) { return JSON.parse(JSON.stringify(p)); }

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

  class PLC {
    constructor(io) {
      this.io = io;
      this.phys = {}; this.cut = {}; this.bits = {}; this.tm = {}; this.ct = {}; this.t = 0;
      (io.in || []).forEach(i => { this.phys[i.tag] = 0; this.bits[i.tag] = false; });
      (io.out || []).forEach(o => { this.bits[o.tag] = false; });
      (io.bits || []).forEach(b => { this.bits[b] = false; });
      (io.timers || []).forEach(n => { this.tm[n] = { pre: 0, acc: 0, en: false, tt: false, dn: false }; });
      (io.counters || []).forEach(n => { this.ct[n] = { pre: 0, acc: 0, cu: false, dn: false }; });
    }
    get(tag) {
      if (!tag) return false;
      const d = tag.indexOf('.');
      if (d > 0) {
        const o = this.tm[tag.slice(0, d)] || this.ct[tag.slice(0, d)];
        return !!(o && o[tag.slice(d + 1).toLowerCase()]);
      }
      return !!this.bits[tag];
    }
    readInputs() {
      (this.io.in || []).forEach(i => {
        const p = !!this.phys[i.tag];
        this.bits[i.tag] = this.cut[i.tag] ? false : (i.kind === 'pbnc' ? !p : p);
      });
    }
    cond(c) {
      if (!c || c.op === 'WIRE') return true;
      const v = this.get(c.tag);
      return c.op === 'XIO' ? !v : v;
    }
    evalRung(r) {
      const n = Array(COLS + 1).fill(false); n[0] = true;
      const segs = segments(r);
      const mainPass = [], brPass = r.b.map(() => Array(COLS).fill(false));
      for (let k = 1; k <= COLS; k++) {
        const c = k - 1;
        mainPass[c] = n[c] && this.cond(r.m[c]);
        let v = mainPass[c];
        for (const sg of segs) {
          if (sg.e + 1 !== k) continue;
          let p = n[sg.s];
          for (let j = sg.s; j <= sg.e; j++) { p = p && this.cond(r.b[sg.ri][j]); brPass[sg.ri][j] = p; }
          sg.pass = p; v = v || p;
        }
        n[k] = v;
      }
      return { n, mainPass, brPass, segs, out: n[COLS] };
    }
    exec(o, rin, dt) {
      if (!o || !o.tag) return;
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
          }
          break;
      }
    }
    // One scan: read inputs, solve every rung top to bottom. Returns per-rung state for display.
    scan(prog, dt) {
      this.readInputs();
      const st = prog.map(r => { const e = this.evalRung(r); this.exec(r.o, e.out, dt); return e; });
      this.t += dt;
      return st;
    }
  }

  // Run the commissioning script. Returns { pass, steps: [{ok, msg}], fail }
  function runTests(level, prog, scanMs) {
    const dt = scanMs || 10;
    const plc = new PLC(level.io);
    const run = ms => { for (let t = 0; t < ms; t += dt) plc.scan(prog, dt); };
    const log = [];
    const name = tag => { const io = (level.io.out || []).concat(level.io.in || []).find(x => x.tag === tag); return io ? io.label : tag; };
    run(dt);
    for (const s of level.tests) {
      const [k, a, b, c, d, e] = s;
      if (k === 'wait') run(a);
      else if (k === 'press') plc.phys[a] = 1;
      else if (k === 'release') plc.phys[a] = 0;
      else if (k === 'set') plc.phys[a] = b ? 1 : 0;
      else if (k === 'cut') plc.cut[a] = 1;
      else if (k === 'tap') { for (let i = 0; i < (b || 1); i++) { plc.phys[a] = 1; run(150); plc.phys[a] = 0; run(150); } }
      else if (k === 'expect') {
        const bad = Object.keys(a).filter(t => plc.get(t) !== !!a[t]);
        if (bad.length) {
          const got = bad.map(t => name(t) + ' was ' + (plc.get(t) ? 'ON' : 'OFF')).join(', ');
          log.push({ ok: false, msg: b, got });
          return { pass: false, steps: log };
        }
        log.push({ ok: true, msg: b });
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
        if (got) { log.push({ ok: false, msg: e, got }); return { pass: false, steps: log }; }
        log.push({ ok: true, msg: e });
      }
    }
    return { pass: true, steps: log };
  }

  root.LL = { COLS, MAX_BRANCH_ROWS, MAX_RUNGS, COND_OPS, OUT_OPS, blankRung, parseIns, fromSpec, clone, countIns, segments, PLC, runTests };
})(typeof window !== 'undefined' ? window : globalThis);
