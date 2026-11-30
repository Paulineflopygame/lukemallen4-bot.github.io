// Dad's Arcade shared leaderboard. Paste the Apps Script web app URL below.
(() => {
  const URL = 'https://script.google.com/macros/s/AKfycbwgngbp-OyoMOmOAfIuwQFfMdRnr-ufGCfbHvfNLF4bCesDxRgjTNrj4LpYxkVSip3CaA/exec';

  const css = `
  .ab{margin:12px 0 4px;text-align:left;font-family:Nunito,system-ui,sans-serif}
  .ab-h{font-weight:800;font-size:15px;margin-bottom:6px;text-align:center}
  .ab-f{display:flex;gap:6px}
  .ab-in{flex:1;min-width:0;font:16px Nunito,system-ui,sans-serif;min-height:44px;padding:6px 10px;border-radius:10px;border:2px solid #8888;background:#fff;color:#111;user-select:text;-webkit-user-select:text}
  .ab-b{font:800 15px Nunito,system-ui,sans-serif;min-height:44px;padding:6px 12px;border-radius:10px;border:0;background:#1d2347;color:#fff;cursor:pointer;white-space:nowrap}
  .ab-b:disabled{opacity:.7}
  .ab-in:focus-visible,.ab-b:focus-visible{outline:3px solid #ffd400;outline-offset:2px}
  .ab-list{list-style:none;margin:8px 0 0;padding:0;counter-reset:r}
  .ab-list li{display:flex;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:8px;counter-increment:r;font-size:15px}
  .ab-list li::before{content:counter(r) ".";width:1.6em;opacity:.6;font-weight:800}
  .ab-list li span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ab-list li b{white-space:nowrap}
  .ab-list li:nth-child(odd){background:#8881}
  .ab-list li.me{background:#ffd40066;font-weight:800}
  .ab-empty{font-size:14px;opacity:.75;text-align:center;margin:8px 0 0}`;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const getName = () => { try { return localStorage.getItem('arcadeName') || ''; } catch (e) { return ''; } };
  const setName = n => { try { localStorage.setItem('arcadeName', n); } catch (e) {} };
  // Personal best per game + name, remembered on this device.
  const bestKey = (g, n) => 'arcadeBest:' + g + ':' + String(n).toLowerCase();
  const getBest = (g, n) => { try { return Number(localStorage.getItem(bestKey(g, n))) || 0; } catch (e) { return 0; } };
  const setBest = (g, n, s) => { try { if (s > getBest(g, n)) localStorage.setItem(bestKey(g, n), String(s)); } catch (e) {} };

  async function call(params) {
    if (!URL) throw new Error('not set up');
    const r = await fetch(URL + '?' + new URLSearchParams(params), { cache: 'no-store' });
    return r.json();
  }

  function list(top, me) {
    if (!top || !top.length) return '<p class="ab-empty">No scores yet. Be the first!</p>';
    const m = (me || '').toLowerCase();
    return '<ol class="ab-list">' + top.map((t, i) =>
      `<li class="${String(t.name).toLowerCase() === m ? 'me' : ''}"><span>${i === 0 ? '👑 ' : ''}${esc(t.name)}</span><b>${esc(Number(t.score).toLocaleString())}</b></li>`
    ).join('') + '</ol>';
  }

  // Renders name box + Post button + top 10 into el.
  function board(el, game, score, detail, label) {
    if (!el) return;
    score = Math.max(0, Math.floor(score || 0));
    el.innerHTML = `<div class="ab"><div class="ab-h">Family Leaderboard</div>
      <form class="ab-f"><input class="ab-in" maxlength="16" placeholder="Your name" aria-label="Your name" autocomplete="nickname">
      <button class="ab-b" type="submit">Post ${esc(label || score)}</button></form>
      <div class="ab-l"><p class="ab-empty">Loading…</p></div></div>`;
    const f = el.querySelector('form'), inp = f.querySelector('input'), btn = f.querySelector('button'), L = el.querySelector('.ab-l');
    inp.value = getName();
    if (score <= 0) f.style.display = 'none';
    const show = top => { L.innerHTML = list(top, inp.value.trim()); };
    const post = (n, auto) => {
      setName(n);
      btn.disabled = true; btn.textContent = auto ? 'New best! Posting…' : 'Posting…';
      return call({ action: 'add', game, name: n, score, detail: detail || '' })
        .then(r => {
          if (!r.ok) throw new Error(r.error);
          setBest(game, n, score);
          btn.textContent = auto ? '⭐ New best — posted!' : 'Posted!';
          show(r.top);
        })
        .catch(() => { btn.disabled = false; btn.textContent = 'Try again'; });
    };
    const saved = getName();
    call({ action: 'top', game }).then(r => {
      show(r.top);
      // Returning player: auto-post when they beat their own best for this game.
      if (saved && score > 0) {
        const mine = (r.top || []).find(t => String(t.name).toLowerCase() === saved.toLowerCase());
        const best = Math.max(getBest(game, saved), mine ? Number(mine.score) : 0);
        if (mine) setBest(game, saved, Number(mine.score));
        if (score > best) post(saved, true);
      }
    }).catch(() => {
      L.innerHTML = `<p class="ab-empty">${URL ? "Couldn't reach the leaderboard. Check your connection." : 'Leaderboard coming soon.'}</p>`;
      if (!URL) f.style.display = 'none';
    });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const n = inp.value.trim();
      if (!n) { inp.focus(); return; }
      post(n, false);
    });
  }

  window.Arcade = { board, all: () => call({ action: 'all' }), ready: !!URL, esc };
})();
