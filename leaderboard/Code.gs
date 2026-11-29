// Dad's Arcade leaderboard. Paste this into a new Apps Script project at script.google.com,
// then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
// On first use it creates a Google Sheet called "Dad's Arcade Scores" in your Drive.

// Highest score each game can legitimately produce (keeps typos and pranks out).
const GAMES = {
  'open-wide': 1600,
  'can-toss': 200000,
  'chimney-hop': 2000,
  'high-and-tight': 2000,
  'double-booked': 100000
};
// New games work without editing this script: any simple game id is accepted with this cap.
const DEFAULT_MAX = 100000;
function maxFor_(game) {
  if (GAMES[game]) return GAMES[game];
  return /^[a-z0-9-]{2,30}$/.test(String(game || '')) ? DEFAULT_MAX : 0;
}

function sheet_() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('SHEET_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create("Dad's Arcade Scores");
    props.setProperty('SHEET_ID', ss.getId());
    const sh = ss.getSheets()[0];
    sh.setName('Scores');
    sh.appendRow(['When', 'Game', 'Name', 'Score', 'Detail']);
    sh.setFrozenRows(1);
  }
  return ss.getSheetByName('Scores');
}

// Best score per player for one game, highest first.
function top_(rows, game, n) {
  const best = {};
  rows.forEach(function (r) {
    if (r[1] !== game) return;
    const key = String(r[2]).toLowerCase();
    const score = Number(r[3]);
    if (!best[key] || score > best[key].score) {
      best[key] = { name: String(r[2]), score: score, detail: String(r[4] || '') };
    }
  });
  return Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.score - a.score; })
    .slice(0, n);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = p.action || 'top';
  const sh = sheet_();

  if (action === 'add') {
    const max = maxFor_(p.game);
    const name = String(p.name || '').replace(/[<>&"]/g, '').trim().slice(0, 16);
    const score = Math.floor(Number(p.score));
    if (!max || !name || !(score >= 0 && score <= max)) return out_({ ok: false, error: 'bad input' });
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      sh.appendRow([new Date(), p.game, name, score, String(p.detail || '').slice(0, 60)]);
    } finally {
      lock.releaseLock();
    }
  }

  const last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 5).getValues() : [];

  if (action === 'all') {
    const games = {};
    const ids = {};
    Object.keys(GAMES).forEach(function (g) { ids[g] = true; });
    rows.forEach(function (r) { ids[r[1]] = true; });
    Object.keys(ids).forEach(function (g) { games[g] = top_(rows, g, 3); });
    return out_({ ok: true, games: games });
  }
  if (!maxFor_(p.game)) return out_({ ok: false, error: 'unknown game' });
  return out_({ ok: true, top: top_(rows, p.game, 10) });
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
