/* Each physical track has one direction for the whole campaign.
   Stations keep their positions as the map grows. */
const TicketRailway = (() => {
  const cities = {
    acorn:  { name: 'Acorn Hill',   x: 132, y: 232, icon: 'acorn',   color: '#97652b' },
    pine:   { name: 'Pine Hollow',  x: 327, y: 103, icon: 'pine',    color: '#347357' },
    willow: { name: 'Willow Bay',   x: 652, y: 204, icon: 'boat',    color: '#327985' },
    clover: { name: 'Clover Farm',  x: 439, y: 349, icon: 'clover',  color: '#587437' },
    mill:   { name: 'Mill Creek',   x: 155, y: 377, icon: 'mill',    color: '#9a582e' },
    fox:    { name: 'Foxbridge',    x: 562, y: 85,  icon: 'fox',     color: '#a65433' },
    apple:  { name: 'Applewick',    x: 388, y: 222, icon: 'apple',   color: '#ad5050' },
    peak:   { name: 'Peak Pass',    x: 124, y: 76,  icon: 'peak',    color: '#51678a' },
    star:   { name: 'Star Point',   x: 672, y: 370, icon: 'star',    color: '#946a20' }
  };
  // Distances are rounded once from the drawn curves (35 map units per mile).
  // The curve strings contain SVG control points; endpoints come from the cities.
  const tracks = [
    ['acorn', 'clover', 10, 'C 230 246 276 351', 0.50],
    ['acorn', 'pine', 7, 'C 187 237 217 104', 0.53],
    ['pine', 'willow', 10, 'C 426 89 529 160', 0.53],
    ['willow', 'clover', 8, 'C 637 287 544 357', 0.44],
    ['clover', 'pine', 10, 'C 407 303 322 301 300 254 C 268 205 283 159', 0.47],
    ['acorn', 'mill', 5, 'C 79 277 99 349', 0.48],
    ['mill', 'clover', 9, 'C 227 436 344 394', 0.54],
    ['willow', 'acorn', 16, 'C 586 255 564 302 475 301 C 345 307 263 196', 0.39],
    ['pine', 'fox', 7, 'C 392 45 483 44', 0.55],
    ['fox', 'willow', 4, 'C 618 96 628 150', 0.61],
    ['clover', 'fox', 9, 'C 550 321 520 163', 0.49],
    ['clover', 'apple', 4, 'C 397 311 384 281', 0.53],
    ['apple', 'pine', 4, 'C 365 187 315 171', 0.52],
    ['apple', 'willow', 8, 'C 477 195 530 201', 0.52],
    ['acorn', 'peak', 5, 'C 78 198 88 122', 0.47],
    ['peak', 'pine', 6, 'C 188 42 247 70', 0.48],
    ['apple', 'peak', 9, 'C 307 217 215 147', 0.47],
    ['willow', 'star', 6, 'C 720 248 717 327', 0.49],
    ['star', 'clover', 7, 'C 603 427 521 406', 0.49],
    ['pine', 'mill', 10, 'C 249 141 266 217 238 269 C 219 306 179 315', 0.65],
    ['star', 'acorn', 23, 'C 616 448 503 442 392 435 C 298 430 197 455 111 426 C 49 398 50 280', 0.55],
    ['apple', 'acorn', 8, 'C 313 171 216 160', 0.71]
  ].map(([from, to, miles, curve, signAt]) => ({ id: from + '-' + to, from, to, miles, curve, signAt }));

  const changes = [
    { name: 'Meadow Valley', add: ['acorn', 'pine', 'willow', 'clover'], close: [] },
    { name: 'Mill Creek Detour', add: ['mill'], close: ['acorn-clover'] },
    { name: 'Over Foxbridge', add: ['fox'], close: ['pine-willow'] },
    { name: 'Orchard Junction', add: ['apple'], close: ['clover-pine'] },
    { name: 'Through the Peaks', add: ['peak'], close: ['acorn-pine'] },
    { name: 'The Grand Tour', add: ['star'], close: ['willow-clover', 'apple-peak', 'pine-mill'] }
  ];
  let stops = [];
  const closed = new Set();
  const stages = changes.map(({ name, add, close }) => {
    stops = [...stops, ...add];
    close.forEach(id => closed.add(id));
    const routes = tracks.filter(t => stops.includes(t.from) && stops.includes(t.to));
    return { name, stops, routes, closed: new Set(closed), start: 'acorn' };
  });

  function milesOf(rides) {
    return rides.reduce((miles, track) => miles + track.miles, 0);
  }

  function trip(stage, rides = []) {
    const current = rides.length ? rides[rides.length - 1].to : stage.start;
    const visited = new Set([stage.start, ...rides.map(t => t.to)]);
    const used = new Set(rides.map(t => t.id));
    const allStamped = visited.size === stage.stops.length;
    const won = allStamped && current === stage.start;
    const departures = won ? [] : stage.routes.filter(t =>
      t.from === current && !stage.closed.has(t.id) && !used.has(t.id));
    return { current, used, visited, allStamped, won, departures, miles: milesOf(rides) };
  }

  function ride(stage, rides, destination) {
    const track = trip(stage, rides).departures.find(t => t.to === destination);
    return track ? [...rides, track] : null;
  }

  function restore(stage, destinations) {
    if (!Array.isArray(destinations) || destinations.length > stage.routes.length) return [];
    let rides = [];
    for (const to of destinations) {
      rides = ride(stage, rides, to);
      if (!rides) return [];
    }
    return rides;
  }

  // The six small maps fit an exact search over unused directed tracks. Once a
  // circuit wins, longer prefixes cannot improve it because every track costs miles.
  function findFinish(stage, prefix = []) {
    let best = null, bestMiles = Infinity;
    function search(rides, extraMiles) {
      if (extraMiles >= bestMiles) return;
      const status = trip(stage, rides);
      if (status.won) {
        best = rides.slice(prefix.length);
        bestMiles = extraMiles;
        return;
      }
      for (const track of status.departures) search([...rides, track], extraMiles + track.miles);
    }
    search(prefix, 0);
    return best;
  }

  for (const stage of stages) {
    const route = findFinish(stage);
    if (!route) throw new Error('No round trip for ' + stage.name);
    stage.shortestMiles = milesOf(route);
  }

  function hint(stage, rides) {
    if (trip(stage, rides).won) return null;
    for (let undo = 0; undo <= rides.length; undo++) {
      const path = findFinish(stage, rides.slice(0, rides.length - undo));
      if (path?.length) return { undo, to: path[0].to };
    }
    return null;
  }

  return { cities, stages, trip, ride, restore, milesOf, findFinish, hint };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = TicketRailway;
