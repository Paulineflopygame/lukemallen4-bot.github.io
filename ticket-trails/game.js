(() => {
  'use strict';
  const { cities, stages, trip, ride, restore, hint } = TicketRailway;
  const byId = id => document.getElementById(id);
  const icon = id => '<svg class="ui-icon" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
  const badge = city => '<svg class="landmark" aria-hidden="true" viewBox="0 0 32 32"><use href="#stamp-' + city.icon + '"/></svg>';
  const storageKey = 'dadsArcade.ticketTrails.v2';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const validIndex = n => Number.isInteger(n) && n >= 0 && n < stages.length;
  const miles = n => n + ' mi';

  function readSave(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  // An older ticket can keep travelling. Its original badges do not certify a round trip.
  const saved = readSave(storageKey) || readSave('dadsArcade.ticketTrails.v1');
  let index = validIndex(saved?.stage) ? saved.stage : 0;
  let stage = stages[index];
  let rides = restore(stage, saved?.route);
  function validBest(value, i) {
    return Number.isSafeInteger(value) && value >= stages[i].shortestMiles;
  }
  const bests = stages.map((_, i) => validBest(saved?.bests?.[i], i) ? saved.bests[i] : null);
  const sound = TicketSounds.create(saved?.sound !== false);
  let frame = null;
  let moving = false;
  const paths = new Map();

  function save() {
    try {
      // Retain a shorter record set in another tab.
      const other = readSave(storageKey)?.bests;
      bests.forEach((value, i) => {
        if (validBest(other?.[i], i)) bests[i] = Math.min(value ?? Infinity, other[i]);
      });
      localStorage.setItem(storageKey, JSON.stringify({
        stage: index, route: rides.map(t => t.to), bests, sound: sound.enabled
      }));
    } catch { /* The whole game also works when browser storage is unavailable. */ }
  }

  function soundButton() {
    const button = byId('sound');
    button.setAttribute('aria-pressed', String(sound.enabled));
    button.title = sound.enabled ? 'Turn sound off' : 'Turn sound on';
    button.innerHTML = icon(sound.enabled ? 'volume' : 'mute') + '<span>Sound ' + (sound.enabled ? 'on' : 'off') + '</span>';
  }

  function stagePicker() {
    const line = byId('stage-line');
    if (!line.children.length) {
      stages.forEach((item, i) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'stage-stop'; button.dataset.stage = i;
        button.innerHTML = '<span>' + (i + 1) + '</span>';
        line.append(button);
      });
    }
    [...line.children].forEach((button, i) => {
      if (i === index) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      button.classList.toggle('done', bests[i] !== null);
      button.title = 'Stage ' + (i + 1) + ' · ' + stages[i].name + (bests[i] !== null ? ' (complete)' : '');
      button.setAttribute('aria-label', button.title);
    });
  }

  function drawTracks(status) {
    const group = byId('tracks');
    paths.clear();
    const ranked = stage.routes.map(track => {
      let state = 'open';
      if (stage.closed.has(track.id)) state = 'closed';
      else if (status.used.has(track.id)) state = 'used';
      else if (status.departures.includes(track)) state = 'outbound';
      return { track, state };
    });
    const layers = { closed: 0, used: 1, open: 2, outbound: 3 };
    ranked.sort((a, b) => layers[a.state] - layers[b.state]);
    group.innerHTML = ranked.map(({ track, state }) => {
      const a = cities[track.from], b = cities[track.to];
      const d = 'M ' + a.x + ' ' + a.y + ' ' + track.curve + ' ' + b.x + ' ' + b.y;
      const rail = cls => '<path class="' + cls + '" d="' + d + '"/>';
      const solid = state === 'outbound' || state === 'open';
      return '<g class="route ' + state + '" data-track="' + track.id + '">' +
        '<title>' + a.name + ' to ' + b.name + ' · ' + miles(track.miles) + '</title>' +
        rail('halo') + (solid ? rail('ties') : '') + rail('rail') + (solid ? rail('gauge') : '') +
        (state === 'outbound' ? '<path class="track-hit" stroke="transparent" stroke-width="18" d="' + d + '"/>' : '') +
        '<g class="marker"></g></g>';
    }).join('');

    [...group.children].forEach((element, i) => {
      const { track, state } = ranked[i];
      const path = element.querySelector('.rail');
      const length = path.getTotalLength(), distance = length * track.signAt;
      const point = path.getPointAtLength(distance);
      const marker = element.querySelector('.marker');
      let angle = 0;
      if (state === 'closed') {
        marker.innerHTML = '<rect class="closed-sign" x="-7" y="-7" width="14" height="14" rx="3"/><path class="cross" d="m-3-3 6 6m0-6-6 6"/>';
      } else if (state === 'used') {
        marker.innerHTML = '<circle class="used-sign" r="7"/><path class="check" d="m-3.5 0 2.3 2.3 4.7-5"/>';
      } else {
        const before = path.getPointAtLength(distance - 1), after = path.getPointAtLength(distance + 1);
        angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
        marker.innerHTML = '<circle class="sign" r="8.6"/><path class="arrow" d="M-4 0h7m-3-3.3L3.3 0 0 3.3"/>';
      }
      marker.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ') rotate(' + angle + ')');
      paths.set(track.id, path);
    });
  }

  function drawStations(status) {
    byId('stations').innerHTML = stage.stops.map(id => {
      const c = cities[id];
      const here = id === status.current, taken = status.visited.has(id);
      const available = status.departures.some(t => t.to === id);
      const classes = ['station', here && 'here', taken && 'visited', available && 'available'].filter(Boolean).join(' ');
      const role = available ? 'role="button" tabindex="0"' : 'role="img"';
      const home = id === stage.start;
      const label = (available ? 'Ride to ' : '') + c.name + (home ? ', home station' : '') +
        (here ? ', your train is here' : taken ? ', already stamped' : '');
      const w = Math.max(79, c.name.length * 8.6 + 13);
      return '<g class="' + classes + '" data-city="' + id + '" transform="translate(' + c.x + ' ' + c.y + ')" ' + role + ' aria-label="' + label + '">' +
        '<title>' + label + '</title><rect class="hit" x="' + (-w/2) + '" y="-24" width="' + w + '" height="68" rx="16"/>' +
        '<g class="station-face">' + (home && status.allStamped && !status.won ? '<circle class="home-ring" r="25"/>' : '') +
        '<ellipse class="node-shadow" cy="3" rx="22" ry="19"/><circle class="rim" r="21"/><circle class="inside" r="16.5"/>' +
        '<use href="#stamp-' + c.icon + '" x="-11.5" y="-11.5" width="23" height="23" color="' + c.color + '"/>' +
        (taken && !here ? '<circle class="collected" cx="15" cy="-13" r="6"/><path class="collected-mark" d="m12-13 2 2 3.8-4"/>' : '') +
        '</g><g class="station-label"><rect class="place" x="' + (-w/2) + '" y="21" width="' + w + '" height="23" rx="7"/><text class="city-name" y="37.5">' + c.name + '</text></g></g>';
    }).join('');
    const c = cities[status.current];
    byId('train').setAttribute('transform', 'translate(' + c.x + ' ' + c.y + ')');
  }

  function drawTicket(status) {
    byId('trip-miles').textContent = miles(status.miles);
    byId('target-miles').textContent = miles(stage.shortestMiles);
    byId('stamp-count').textContent = status.visited.size + ' / ' + stage.stops.length;
    byId('stamps').innerHTML = stage.stops.map(id => {
      const c = cities[id], stamped = status.visited.has(id);
      return '<li data-stamp="' + id + '" class="' + (stamped ? 'stamped' : '') + '">' +
        '<span class="stamp-seal" aria-hidden="true">' + badge(c) + (stamped ? '<b>' + icon('check') + '</b>' : '') + '</span>' +
        '<span class="stamp-name">' + c.name + '<span class="sr-only">' + (stamped ? ', stamped' : ', still to visit') + '</span></span></li>';
    }).join('');
  }

  function departures(status) {
    byId('depart-title').textContent = status.won ? 'Ticket complete!' : status.allStamped ? 'Homeward bound' : 'Departures';
    byId('from').innerHTML = (status.won ? 'Arrived at ' : 'From ') + '<b>' + cities[status.current].name + '</b>';
    if (status.won) {
      byId('choices').innerHTML = '<button class="primary" id="review">View scorecard' + icon('ticket') + '</button>';
    } else if (!status.departures.length) {
      byId('choices').innerHTML = '<p class="arrived">End of the line! Undo a ride to try another track.</p><button class="primary" id="backtrack">Undo a ride' + icon('undo') + '</button>';
    } else {
      byId('choices').innerHTML = status.departures.map(t => {
        const c = cities[t.to];
        return '<button class="choice" data-to="' + t.to + '" aria-label="Take the train to ' + c.name + ', ' + t.miles + ' miles">' +
          badge(c) + '<span>' + c.name + '</span><span class="choice-miles">' + miles(t.miles) + '</span>' + icon('arrow') + '</button>';
      }).join('');
    }
  }

  function showResult(status) {
    if (!status.won) return;
    const last = index === stages.length - 1;
    const extra = status.miles - stage.shortestMiles;
    byId('score-stage').textContent = stage.name + ' · Stage ' + (index + 1) + ' of ' + stages.length;
    byId('score-title').textContent = last ? 'Grand Tour complete!' : 'Back at ' + cities[stage.start].name + '!';
    byId('score-miles').textContent = miles(status.miles);
    byId('score-minimum').textContent = miles(stage.shortestMiles);
    byId('score-best').textContent = miles(bests[index]);
    byId('score-note').textContent = extra === 0 ? 'You matched the shortest possible route!' :
      'Every stamp made it home! Your trip was ' + extra + (extra === 1 ? ' mile' : ' miles') + ' longer than the shortest route.';
    byId('next').querySelector('span').textContent = last ? 'Back to stage 1' : 'Next stage';
    if (byId('instructions').open) byId('instructions').close();
    if (!byId('result').open) byId('result').showModal();
    byId('next').focus({ preventScroll: true });
  }

  function render() {
    const status = trip(stage, rides);
    byId('stage-title').textContent = stage.name;
    const home = cities[stage.start].name;
    byId('objective').textContent = status.won ? 'Every city stamped. Your train is home at ' + home + '!' :
      status.allStamped ? 'All stamps collected! Follow unused tracks home to ' + home + '.' :
      'Stamp every city, then ride home to ' + home + '. Each one-way track works once.';
    document.title = stage.name + ' · Ticket Trails';
    byId('stage-number').textContent = 'Stage ' + (index + 1) + ' of ' + stages.length;
    byId('map-description').textContent = 'One-way trains through ' + stage.name;
    byId('track-count').textContent = (stage.routes.length - stage.closed.size - status.used.size) + ' open · ' + stage.closed.size + ' closed';
    byId('undo').disabled = rides.length === 0;
    byId('hint').disabled = status.won;
    byId('feedback').textContent = '';
    stagePicker(); drawTracks(status); drawStations(status); drawTicket(status); departures(status);
  }

  function stopTrain() {
    sound.stopTrain();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; moving = false;
    byId('map-window').classList.remove('moving');
  }

  function focusDeparture() {
    byId('choices').querySelector('button')?.focus({ preventScroll: true });
  }

  function travel(to, keyboard = false) {
    if (moving) return;
    const updated = ride(stage, rides, to);
    if (!updated) return;
    sound.unlock();
    const track = updated[updated.length - 1], path = paths.get(track.id);
    const newStamp = !trip(stage, rides).visited.has(to);
    moving = true;
    byId('map-window').classList.add('moving');
    byId('feedback').textContent = '';
    document.querySelectorAll('.choice').forEach(button => { button.disabled = true; });
    byId('undo').disabled = true; byId('hint').disabled = true;
    const arrive = () => {
      stopTrain();
      rides = updated;
      const status = trip(stage, rides);
      if (status.won) bests[index] = Math.min(bests[index] ?? Infinity, status.miles);
      save(); render(); centerTrain(to);
      if (newStamp) {
        document.querySelector('[data-stamp="' + to + '"]').classList.add('fresh');
        sound.stamp();
      }
      const count = status.visited.size + ' of ' + stage.stops.length + ' cities stamped.';
      byId('announce').textContent = 'Arrived at ' + cities[to].name + '. ' + count + (status.won ? ' Ticket complete!' : '');
      if (status.won) { sound.finish(); showResult(status); }
      else if (keyboard) focusDeparture();
    };
    if (reducedMotion.matches || !path) { sound.shortRide(); arrive(); return; }
    sound.startTrain();
    const length = path.getTotalLength(), duration = Math.min(1080, 400 + length * 1.15);
    const start = performance.now();
    function step(time) {
      const fraction = Math.min(1, (time - start) / duration);
      const dist = length * fraction * fraction * (3 - 2 * fraction);
      const p = path.getPointAtLength(dist);
      const a = path.getPointAtLength(Math.max(0, dist - 1));
      const b = path.getPointAtLength(Math.min(length, dist + 1));
      const facing = b.x < a.x ? -1 : 1;
      const tilt = Math.max(-18, Math.min(18, Math.atan2(b.y - a.y, Math.abs(b.x - a.x)) * 180 / Math.PI));
      byId('train').setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ') scale(' + facing + ' 1) rotate(' + tilt + ')');
      if (fraction < 1) frame = requestAnimationFrame(step);
      else arrive();
    }
    frame = requestAnimationFrame(step);
  }

  function setZoom(on) {
    const scroll = byId('map-scroll'), view = byId('map-window');
    view.classList.toggle('is-zoomed', on);
    const button = byId('zoom');
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Show whole map' : 'Zoom map');
    button.title = button.getAttribute('aria-label');
    button.innerHTML = icon(on ? 'minus' : 'plus');
    if (on) centerTrain(trip(stage, rides).current);
    else { scroll.scrollTop = 0; scroll.scrollLeft = 0; }
  }

  function centerTrain(id) {
    if (!byId('map-window').classList.contains('is-zoomed')) return;
    const c = cities[id], scroll = byId('map-scroll');
    scroll.scrollLeft = scroll.scrollWidth * c.x / 800 - scroll.clientWidth / 2;
    scroll.scrollTop = scroll.scrollHeight * c.y / 460 - scroll.clientHeight / 2;
  }

  function startStage(number) {
    if (byId('result').open) byId('result').close();
    stopTrain(); sound.stopAll();
    index = number; stage = stages[index]; rides = [];
    setZoom(false); save(); render();
    byId('announce').textContent = 'Stage ' + (index + 1) + '. ' + stage.name + '. Starting at Acorn Hill.';
  }

  function undo(keyboard = false) {
    if (moving || !rides.length) return;
    rides = rides.slice(0, -1);
    save(); render();
    const status = trip(stage, rides);
    centerTrain(status.current);
    byId('announce').textContent = 'Ride undone. Back at ' + cities[status.current].name + '. ' +
      status.visited.size + ' of ' + stage.stops.length + ' cities stamped.';
    if (keyboard) focusDeparture();
  }

  function showHint() {
    if (moving) return;
    const answer = hint(stage, rides);
    if (!answer) return;
    const name = cities[answer.to].name;
    if (answer.undo) {
      const count = answer.undo === 1 ? 'one ride' : answer.undo + ' rides';
      byId('feedback').textContent = 'For a route that gets you home, undo ' + count + '. Then ride to ' + name + '.';
    } else {
      const suggested = answer.to;
      byId('feedback').textContent = 'Try the train to ' + name + '.';
      document.querySelector('.choice[data-to="' + suggested + '"]')?.classList.add('suggested');
      document.querySelector('.station[data-city="' + suggested + '"]')?.classList.add('suggested');
      document.querySelector('.route[data-track="' + trip(stage, rides).current + '-' + suggested + '"]')?.classList.add('hinted');
    }
  }

  function chooseCity(id, keyboard = false) {
    if (moving) return;
    const status = trip(stage, rides);
    if (status.won) return;
    if (status.departures.some(t => t.to === id)) { travel(id, keyboard); return; }
    const track = stage.routes.find(t => t.from === status.current && t.to === id);
    let note = 'There’s no train going that way from ' + cities[status.current].name + '.';
    if (id === status.current) note = 'Your train is here. Choose a city under Departures.';
    else if (track && stage.closed.has(track.id)) note = 'That track is closed for this stage.';
    else if (track && status.used.has(track.id)) note = 'You’ve already ridden that track. Try a fresh one.';
    byId('feedback').textContent = note;
  }

  byId('stations').addEventListener('click', e => {
    const item = e.target.closest('[data-city]');
    if (item) chooseCity(item.dataset.city, e.detail === 0);
  });
  byId('stations').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const item = e.target.closest('.available');
    if (item) { e.preventDefault(); chooseCity(item.dataset.city, true); }
  });
  byId('tracks').addEventListener('click', e => {
    const item = e.target.closest('.outbound');
    if (item) travel(stage.routes.find(t => t.id === item.dataset.track).to);
  });
  byId('choices').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.to) travel(button.dataset.to, e.detail === 0);
    if (button.id === 'backtrack') undo(e.detail === 0);
    if (button.id === 'review') showResult(trip(stage, rides));
  });
  byId('stage-line').addEventListener('click', e => {
    const button = e.target.closest('[data-stage]');
    if (button && Number(button.dataset.stage) !== index) startStage(Number(button.dataset.stage));
  });
  byId('undo').addEventListener('click', e => undo(e.detail === 0));
  byId('restart').addEventListener('click', () => startStage(index));
  byId('hint').addEventListener('click', showHint);
  byId('zoom').addEventListener('click', () => setZoom(!byId('map-window').classList.contains('is-zoomed')));
  byId('sound').addEventListener('click', () => {
    sound.setEnabled(!sound.enabled);
    if (sound.enabled && moving) sound.startTrain();
    soundButton(); save();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.stopAll();
    else if (moving) sound.startTrain();
  });
  window.addEventListener('pagehide', sound.stopAll);
  byId('next').addEventListener('click', e => {
    startStage((index + 1) % stages.length);
    if (e.detail === 0) focusDeparture();
  });
  byId('replay').addEventListener('click', e => {
    startStage(index);
    if (e.detail === 0) focusDeparture();
  });
  byId('close-result').addEventListener('click', () => byId('result').close());
  byId('result').addEventListener('close', () => byId('review')?.focus({ preventScroll: true }));
  const dialog = byId('instructions');
  byId('help').addEventListener('click', () => dialog.showModal());
  byId('close-help').addEventListener('click', () => dialog.close());
  byId('play').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) dialog.close();
  });
  if (location.protocol === 'file:') byId('arcade')?.remove();
  const initial = trip(stage, rides);
  if (initial.won) {
    bests[index] = Math.min(bests[index] ?? Infinity, initial.miles);
    save();
  }
  soundButton(); render();
  if (initial.won) showResult(initial);
})();
