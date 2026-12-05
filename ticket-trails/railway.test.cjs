const test = require('node:test');
const assert = require('node:assert/strict');
const { stages, trip, ride, restore, findFinish, hint, milesOf } = require('./railway.js');

// Enumerate complete circuits independently of the game's move and search functions.
function circuitLengths(stage) {
  const lengths = [];
  function walk(here, used, visited, miles) {
    if (here === stage.start && visited.size === stage.stops.length) {
      lengths.push(miles);
      return;
    }
    for (const link of stage.routes) {
      if (link.from !== here || stage.closed.has(link.id) || used.has(link.id)) continue;
      walk(link.to, new Set([...used, link.id]), new Set([...visited, link.to]), miles + link.miles);
    }
  }
  walk(stage.start, new Set(), new Set([stage.start]), 0);
  return lengths;
}

for (const [i, stage] of stages.entries()) {
  test('stage ' + (i + 1) + ' has an exact shortest legal round trip', () => {
    const physical = stage.routes.map(t => [t.from, t.to].sort().join('-'));
    assert.equal(new Set(physical).size, physical.length);
    assert.ok(stage.routes.every(t => Number.isInteger(t.miles) && t.miles > 0));
    const lengths = circuitLengths(stage);
    assert.ok(lengths.length);
    assert.equal(stage.shortestMiles, Math.min(...lengths));
    if (i > 0) assert.ok(Math.max(...lengths) > stage.shortestMiles);
    let rides = [];
    for (const track of findFinish(stage)) {
      rides = ride(stage, rides, track.to);
      assert.ok(rides);
    }
    const status = trip(stage, rides);
    assert.ok(status.won && status.allStamped);
    assert.equal(status.current, stage.start);
    assert.equal(status.miles, stage.shortestMiles);
    assert.equal(status.used.size, rides.length);
    assert.deepEqual(restore(stage, rides.map(t => t.to)), rides);
    assert.deepEqual(status.departures, []);
    assert.equal(hint(stage, rides), null);
    if (i === 0) return;
    const previous = stages[i - 1];
    assert.ok(previous.stops.every(id => stage.stops.includes(id)));
    assert.ok(stage.stops.length > previous.stops.length);
    assert.ok(previous.routes.some(t => !previous.closed.has(t.id) && stage.closed.has(t.id)));
  });
}

test('the last stamp unlocks the homeward leg; an early homecoming keeps the train running', () => {
  const stage = stages[0];
  const stamped = restore(stage, ['clover', 'pine', 'willow']);
  assert.ok(trip(stage, stamped).allStamped);
  assert.equal(trip(stage, stamped).won, false);
  assert.deepEqual(hint(stage, stamped), { undo: 0, to: 'acorn' });
  assert.ok(trip(stage, ride(stage, stamped, 'acorn')).won);
  const early = trip(stage, restore(stage, ['pine', 'willow', 'acorn']));
  assert.equal(early.current, stage.start);
  assert.equal(early.won, false);
  assert.ok(early.departures.length);
});

test('a longer legal tour earns completion while its mileage records the detour', () => {
  const stage = stages[1];
  const short = restore(stage, ['mill', 'clover', 'pine', 'willow', 'acorn']);
  const long = restore(stage, ['pine', 'mill', 'clover', 'pine', 'willow', 'acorn']);
  assert.ok(trip(stage, short).won && trip(stage, long).won);
  assert.equal(stage.shortestMiles, 50);
  assert.equal(milesOf(long), 62);
  assert.equal(trip(stage, long.slice(0, -1)).miles, 46);
});

test('backtracking hints recover a trail stranded with all its stamps', () => {
  const stage = stages[0], stuck = restore(stage, ['pine', 'willow', 'clover', 'pine']);
  const status = trip(stage, stuck);
  assert.ok(status.allStamped && !status.won && !status.departures.length);
  assert.equal(findFinish(stage, stuck), null);
  const help = hint(stage, stuck);
  assert.deepEqual(help, { undo: 4, to: 'clover' });
  assert.ok(findFinish(stage, ride(stage, stuck.slice(0, -help.undo), help.to)));
});

test('closed, used and wrong-way tracks stay blocked and old saved trails can continue', () => {
  const stage = stages[1];
  assert.equal(ride(stage, [], 'clover'), null);
  assert.equal(ride(stage, [], 'willow'), null);
  const rides = restore(stage, ['pine', 'willow', 'acorn']);
  assert.equal(trip(stage, rides).visited.size, 3);
  assert.equal(ride(stage, rides, 'pine'), null);
  assert.ok(ride(stage, rides, 'mill'));
  assert.ok(ride(stage, rides.slice(0, -1), 'acorn'));
  assert.deepEqual(restore(stage, ['pine', 'acorn']), []);
  assert.deepEqual(restore(stage, null), []);
});

test('both final branches require leaving home, with distinct unused tracks for the returns', () => {
  const stage = stages.at(-1), route = findFinish(stage);
  for (const city of ['peak', 'mill']) {
    assert.deepEqual(stage.routes.filter(t => t.to === city && !stage.closed.has(t.id)).map(t => t.from), [stage.start]);
  }
  assert.ok(route.filter(t => t.to === stage.start).length >= 2);
});
