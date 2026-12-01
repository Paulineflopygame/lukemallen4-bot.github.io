/* =====================================================================
   LADDER LOGIC — WORK ORDERS
   ---------------------------------------------------------------------
   Every level ("work order") lives in this file. To add a new one, copy
   an entry at the bottom, change it, and push. The game picks it up on
   its own: players who finished everything will see it unlocked with a
   "New" badge. Nothing in index.html needs to change.

   FIELDS
     id      unique, never reuse or rename (saved progress is keyed on it)
     week    which week heading it sits under (see WEEKS)
     kind    'build' (blank program) or 'debug' (start = broken program)
     title, from, story, goal[]   what the player reads on the ticket
     learn[] new instructions to teach: { sym, name, text }
     io      in:  { tag, label, kind: pb | pbnc | sel | ls | eye | gauge, color }
                  pb = push button (N.O.), pbnc = push button wired N.C.,
                  sel = selector switch, ls = limit switch, eye = photo eye
                  estop = mushroom E-stop, maintained, wired N.C.
                  num = a number from a device (scanner), set with +/- (min, max)
                  eye with toggle: true = tap to park a box, tap to clear it
                  eye with flicker: true = adds a "glint" button that chatters it
                  beat = heartbeat from another system, flips every period ms
                         by itself; "unplug" (cut) freezes it where it is
                  gauge = analog level the PLC reads as a number. It moves on
                  its own: start, rate (per second), by: { Output_Tag: rate }
                  while that output is on, min, max, unit
             out: { tag, label, kind: lamp | motor | horn | sol, color }
             bits / timers / counters: internal tag names
             ints:  { tag, label, start } integer tags, shown as readouts
             show:  { tag, label } extra readouts, e.g. 'Box_CTR.ACC'
             power: true  adds a "Power blip" button to the panel
             fifos: { tag, len } queues for FFL / FFU (.EM .DN .POS)
             sorter: a live belt. { motor, speed, len, gap,
                     scanner: { at, eye, lane }, lanes: [{ n, at, eye, divert }],
                     end: { at, eye } }. Positions are 0-100 along the belt.
                     The eyes and scanner lane listed here are driven by the
                     moving boxes (list them in io.in with kind 'eye' / 'scan').
     tools   instructions allowed: XIC XIO OTE OTL OTU TON CTU RES BRANCH
             ONS GRT LES GEQ LEQ EQU NEQ MOV ADD SUB
     par     instruction count for the "tight code" star
     start   optional starting program (rungs, see RUNG FORMAT)
     hint    shown if the player asks (caps that level at 2 stars)
     done    what the boss says when it passes
     open    true = always unlocked (lets experienced players skip ahead)
     guide   step-by-step coaching for Intern Week (see GUIDE below)
     tests   the commissioning script (see TEST STEPS)

   RUNG FORMAT
     { m: ['XIC Start_PB', 'XIO Stop_PB'],      main row, left to right
       b: [['XIC Motor']],                       branch rows (optional)
       o: 'OTE Motor' }                          output ('TON Tmr 3', 'CTU Ctr 5')
     Data: 'GRT Tank_Level 80'  'ONS Bump_ONS'  'MOV 0 Total'  'ADD Total 1 Total'
     Use null to skip a box and 'WIRE' for a plain wire in a branch.

   TEST STEPS  (every test starts with all inputs released, PLC cleared)
     ['wait', ms]                 let the PLC run
     ['press', tag] ['release', tag]
     ['tap', tag, times]          press 150 ms, release 150 ms
     ['set', tag, 0|1]            selector / limit switch / eye position
     ['cut', tag]                 the wire to that input breaks
     ['expect', {tag: 0|1}, 'what should be happening, in plain words']
     ['flash', tag, ms, minMs, maxMs, 'message']  output must blink
     ['expectN', {tag: number}, 'message']        a number must match exactly
     ['between', tag, lo, hi, ms, 'message']      a number stays in range
     ['setN', tag, number]        a number input (scanner) sends this value
     ['power']                    power blips: OTEs and TONs clear, OTL bits stay
     ['uncut', tag]               fix the wire / plug the heartbeat back in
     ['chatter', tag, ms, periodMs, endState]  input flickers on/off
     ['feed', [2, 1, 3, { lane: 2, shiny: true }, { lane: 2, expect: 'end' }]]
                                  boxes to send down the sorter, in order
     ['sortrun', maxMs, 'message']  run until every box lands, then check each
                                  went where it should (its lane, or 'end')
   ===================================================================== */

window.WEEKS = [
  { n: 0, name: 'Intern Week · Start Here' },
  { n: 1, name: 'Week 1 · Push Buttons & Lights' },
  { n: 2, name: 'Week 2 · Making It Remember' },
  { n: 3, name: 'Week 3 · Timers' },
  { n: 4, name: 'Week 4 · Counting' },
  { n: 5, name: 'Week 5 · The Line' },
  { n: 6, name: 'Week 6 · Numbers & One-Shots' },
  { n: 7, name: 'Week 7 · On the Floor' },
  { n: 8, name: 'Week 8 · Troubleshooting' },
  { n: 9, name: 'Week 9 · The Sorter' }
];

/* GUIDE STEPS (Intern Week)
     { say: 'html', at: 'css selector to highlight', until: g => true when done, bad: g => 'warning' or null }
     A step with no `until` shows a Next button. `g` gives:
       g.cell(r,row,c) instruction in that box   g.pick open menu {r,row,c,op,tag} or null
       g.mode 'prog' / 'run'   g.out(tag) output on now   g.was(tag) has been on   g.passed */
const C = (r, row, c) => `.cell[data-r="${r}"][data-row="${row}"][data-c="${c}"]`;
const IN = t => `[data-in="${t}"]`;
const OUT = 4;  // index of the output box on a rung (4 input boxes, then the output)
const is = (g, r, row, c, op, tag) => { const x = g.cell(r, row, c); return !!x && x.op === op && x.tag === tag; };
const where = (r, row, c) => c === OUT ? 'the output box (far right)' : (row ? 'the branch box' : 'that box');
// The four steps it takes to put one instruction in one box.
function put(r, row, c, op, tag, tapSay, opSay, tagSay) {
  const at = g => g.pick && g.pick.r === r && g.pick.row === row && g.pick.c === c;
  return [
    { say: tapSay, at: C(r, row, c), until: g => at(g) || is(g, r, row, c, op, tag) },
    opSay ? { say: opSay, at: `[data-op="${op}"]`, until: g => is(g, r, row, c, op, tag) || (at(g) && g.pick.op === op), back: 1 } : null,
    { say: tagSay, at: `[data-tag="${tag}"]`, until: g => is(g, r, row, c, op, tag) || (at(g) && g.pick.op === op && g.pick.tag === tag), back: opSay ? 2 : 1,
      bad: g => at(g) && g.pick.op !== op ? `First tap <b>${op}</b> in the top row of the menu.` : null },
    { say: 'Tap <b>PLACE</b>.', at: '#pkOk', until: g => is(g, r, row, c, op, tag), back: opSay ? 3 : 2,
      bad: g => !g.pick && g.cell(r, row, c) && !is(g, r, row, c, op, tag) ? `Oops, that's not quite it. Tap ${where(r, row, c)} again and change it.` : null }
  ].filter(Boolean);
}
const RUN = [{ say: 'Time to try it. Flip the key from <b>PROG</b> (program) to <b>RUN</b>.', at: '#mRun', until: g => g.mode === 'run' }];
const COMMISSION = [{ say: 'Last step on every job: <b>COMMISSION</b>. The boss runs a checklist to make sure it does what the ticket asked. Tap it.', at: '#verify', until: g => g.passed }];

window.LEVELS = [
/* ------------------------------------------------------------ INTERN WEEK */
{
  id: 'int-meet', week: 0, kind: 'guided',
  title: 'Meet the PLC',
  from: 'Dale, Maintenance Supervisor',
  story: "Welcome, intern! Every machine in this building, from the conveyors to the sorter, is run by a little computer called a PLC (Programmable Logic Controller). It watches buttons and sensors, and switches lights and motors on and off. Today you don't have to build anything. I already wrote a tiny program. Just follow the yellow bubbles and I'll show you how it works.",
  goal: ['Push the button and the light comes on.', 'Let go and the light goes off.'],
  learn: [
    { sym: 'IN', name: 'Inputs', text: 'Things that tell the PLC what is happening: a button someone pushes, a switch, a sensor that sees a box.' },
    { sym: 'OUT', name: 'Outputs', text: 'Things the PLC turns on and off: lights, motors, horns.' },
    { sym: '🪜', name: 'Ladder logic', text: 'The program is drawn like a ladder. Each rung is one sentence: IF something, THEN do something.' }
  ],
  io: {
    in: [{ tag: 'Push_Button', label: 'PUSH ME', kind: 'pb', color: 'green' }],
    out: [{ tag: 'Light', label: 'LIGHT', kind: 'lamp', color: 'amber' }]
  },
  tools: ['XIC', 'OTE'], par: 2,
  start: [{ m: ['XIC Push_Button'], o: 'OTE Light' }],
  hint: 'Just follow the bubbles. The program is already done.',
  done: "That's it. That's the whole idea. Every machine in this building is just thousands of little rungs like that one.",
  guide: [
    { say: 'This gray box is a <b>control panel</b>. The green button is an <b>input</b> (something a person does). The light is an <b>output</b> (something the machine does).', at: '#panel' },
    { say: 'Under the panel is the <b>program</b>. It\'s drawn like a ladder lying on its side: a rail on the left, a rail on the right, and a <b>rung</b> going across.', at: '.lad' },
    { say: 'Read a rung like a sentence, left to right: <b>IF</b> the button is pressed, <b>THEN</b> turn on the light.', at: '.lad' },
    { say: 'This <b>| |</b> is a <b>contact</b>. Think of it as a gate in a water pipe. It opens when its input (the button) is ON. The name above it says which input it watches.', at: C(0, 0, 0) },
    { say: 'This <b>( )</b> at the end is a <b>coil</b>, the output. If "power" makes it all the way across the rung to here, the light turns on.', at: C(0, 0, OUT) },
    ...RUN,
    { say: 'Now <b>press and hold</b> the green button. Watch the rung turn <span style="color:#1fa64a;font-weight:800">green</span> from left to right, then look at the light.', at: IN('Push_Button'), until: g => g.out('Light') },
    { say: 'See it? Green means power is flowing through. The gate opened, power reached the coil, and the light came on. Now <b>let go</b>.', at: IN('Push_Button'), until: g => g.was('Light') && !g.out('Light') },
    { say: 'Button released, gate closed, power stops, light off. The PLC checks this rung over and over, about a hundred times a second.', at: '.lad' },
    ...COMMISSION
  ],
  tests: [
    ['wait', 200], ['expect', { Light: 0 }, 'Nobody is pushing the button, so the light should be off.'],
    ['press', 'Push_Button'], ['wait', 200], ['expect', { Light: 1 }, 'Pushing the button turns the light on.'],
    ['release', 'Push_Button'], ['wait', 200], ['expect', { Light: 0 }, 'Letting go turns it off.']
  ]
},
{
  id: 'int-first', week: 0, kind: 'guided',
  title: 'Your First Rung',
  from: 'Dale, Maintenance Supervisor',
  story: "Now you write one. The porch light should come on when the light switch is ON, and go off when it's OFF. Just like the light switch in your house. The bubbles will walk you through it.",
  goal: ['Light switch ON: porch light ON.', 'Light switch OFF: porch light OFF.'],
  learn: [
    { sym: '| |', name: 'XIC (the "is it ON?" contact)', text: 'Its real name is Examine If Closed. It lets power through when its input is ON.' },
    { sym: '( )', name: 'OTE (the output coil)', text: 'Output Energize. Turns the output ON when power reaches it.' }
  ],
  io: {
    in: [{ tag: 'Light_Switch', label: 'LIGHT SWITCH', kind: 'sel', on: 'On', off: 'Off' }],
    out: [{ tag: 'Porch_Light', label: 'PORCH LIGHT', kind: 'lamp', color: 'amber' }]
  },
  tools: ['XIC', 'OTE'], par: 2,
  hint: 'Follow the bubbles. Tap "Guide" to start them over.',
  done: "You just wrote your first PLC program. Seriously. That's how every one of them starts.",
  guide: [
    { say: 'Empty ladder this time. You\'re going to build: <b>IF</b> the light switch is ON, <b>THEN</b> turn on the porch light.', at: '.lad' },
    ...put(0, 0, 0, 'XIC', 'Light_Switch',
      'Tap the <b>first box</b> on the rung. That\'s where the IF part goes.',
      null,
      'This menu is your toolbox. <b>| | XIC</b> is already picked. It means "is it ON?". Now tap <b>Light_Switch</b> so it watches the switch.'),
    ...put(0, 0, OUT, 'OTE', 'Porch_Light',
      'Now the THEN part. Tap the box at the <b>far right end</b> of the rung.',
      null,
      '<b>( ) OTE</b> is picked. It turns an output on. Tap <b>Porch_Light</b>.'),
    { say: 'That\'s a complete rung: switch ON → porch light ON.', at: '.lad' },
    ...RUN,
    { say: 'Tap the <b>light switch</b> on the panel to turn it ON.', at: IN('Light_Switch'), until: g => g.out('Porch_Light') },
    { say: 'Porch light\'s on, and the rung is green all the way across. Tap the switch again to turn it OFF.', at: IN('Light_Switch'), until: g => g.was('Porch_Light') && !g.out('Porch_Light') },
    ...COMMISSION
  ],
  tests: [
    ['wait', 200], ['expect', { Porch_Light: 0 }, 'Switch is OFF, so the porch light should be off.'],
    ['set', 'Light_Switch', 1], ['wait', 200], ['expect', { Porch_Light: 1 }, 'Switch ON: porch light ON.'],
    ['set', 'Light_Switch', 0], ['wait', 200], ['expect', { Porch_Light: 0 }, 'Switch OFF: porch light OFF.']
  ]
},
{
  id: 'int-fridge', week: 0, kind: 'guided',
  title: 'The Fridge Light',
  from: 'Dale, Maintenance Supervisor',
  story: "Your fridge light works backwards from a light switch. There's a little switch in the door frame that gets pushed in when the door is CLOSED. The light comes on when the door is NOT closed. For that you need the opposite contact.",
  goal: ['Door closed (switch ON): light OFF.', 'Door open (switch OFF): light ON.'],
  learn: [
    { sym: '|/|', name: 'XIO (the "is it OFF?" contact)', text: 'Examine If Open. The opposite of XIC: lets power through when its input is OFF.' }
  ],
  io: {
    in: [{ tag: 'Door_Closed', label: 'FRIDGE DOOR', kind: 'ls', on: 'Closed', off: 'Open' }],
    out: [{ tag: 'Fridge_Light', label: 'FRIDGE LIGHT', kind: 'lamp', color: 'white' }]
  },
  tools: ['XIC', 'XIO', 'OTE'], par: 2,
  hint: 'Follow the bubbles. Tap "Guide" to start them over.',
  done: "Now you know both contacts. XIC asks 'is it on?', XIO asks 'is it off?'. Everything else is built out of those two.",
  guide: [
    { say: 'You want: <b>IF</b> the door is <b>NOT</b> closed, <b>THEN</b> fridge light ON.', at: '.lad' },
    ...put(0, 0, 0, 'XIO', 'Door_Closed',
      'Tap the <b>first box</b>.',
      'This time tap <b>|/| XIO</b> in the top row. The slash means "NOT": it lets power through when the input is OFF.',
      'Now tap <b>Door_Closed</b>.'),
    ...put(0, 0, OUT, 'OTE', 'Fridge_Light',
      'Tap the <b>output box</b> at the far right.',
      null,
      'Tap <b>Fridge_Light</b>.'),
    ...RUN,
    { say: 'The door starts OPEN, so the light should already be on. See the <b>|/|</b> is green? The door switch is OFF, so "NOT closed" is true.', at: '.lad', until: g => g.out('Fridge_Light') },
    { say: 'Tap the <b>FRIDGE DOOR</b> switch to close the door.', at: IN('Door_Closed'), until: g => g.was('Fridge_Light') && !g.out('Fridge_Light') },
    { say: 'Door closed, light off. Just like home.', at: '#panel' },
    ...COMMISSION
  ],
  tests: [
    ['wait', 200], ['expect', { Fridge_Light: 1 }, 'The door starts open, so the light should be on.'],
    ['set', 'Door_Closed', 1], ['wait', 200], ['expect', { Fridge_Light: 0 }, 'Door closed: light off.'],
    ['set', 'Door_Closed', 0], ['wait', 200], ['expect', { Fridge_Light: 1 }, 'Door opened again: light on.']
  ]
},
{
  id: 'int-blender', week: 0, kind: 'guided',
  title: 'Lid On, Then Blend',
  from: 'Dale, Maintenance Supervisor',
  story: "A blender only runs if the lid is on AND you're holding the button. Otherwise somebody's wearing a smoothie. Two contacts in a row on the same rung means BOTH have to be true.",
  goal: ['Lid on AND button held: blender runs.', 'Either one missing: blender stays off.'],
  learn: [
    { sym: '| | | |', name: 'Two gates in a row = AND', text: 'Water has to get through the first gate AND the second gate. If either one is shut, nothing gets through.' }
  ],
  io: {
    in: [
      { tag: 'Lid_On', label: 'LID', kind: 'ls', on: 'On', off: 'Off' },
      { tag: 'Blend_PB', label: 'BLEND', kind: 'pb', color: 'green' }
    ],
    out: [{ tag: 'Blender', label: 'BLENDER', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE'], par: 3,
  hint: 'Follow the bubbles. Tap "Guide" to start them over.',
  done: "No smoothie on the ceiling. That 'both have to be true' trick is how every safety interlock in this building works.",
  guide: [
    { say: 'You want: <b>IF</b> the lid is on <b>AND</b> the button is pressed, <b>THEN</b> run the blender.', at: '.lad' },
    ...put(0, 0, 0, 'XIC', 'Lid_On', 'Tap the <b>first box</b>.', null, 'Tap <b>Lid_On</b>.'),
    ...put(0, 0, 1, 'XIC', 'Blend_PB', 'Now tap the <b>second box</b>, right next to it. Two gates in a row.', null, 'Tap <b>Blend_PB</b>.'),
    ...put(0, 0, OUT, 'OTE', 'Blender', 'Tap the <b>output box</b> at the far right.', null, 'Tap <b>Blender</b>.'),
    ...RUN,
    { say: '<b>Hold BLEND</b> with the lid off. Nothing happens: the first gate is shut. Then let go.', at: IN('Blend_PB'), until: g => g.pressed('Blend_PB') },
    { say: 'Let go of BLEND, then tap the <b>LID</b> switch to put the lid on.', at: IN('Lid_On'), until: g => g.pressed('Lid_On') && !g.pressed('Blend_PB') },
    { say: 'Now <b>hold BLEND</b>. Both gates open, the blender runs.', at: IN('Blend_PB'), until: g => g.out('Blender') },
    ...COMMISSION
  ],
  tests: [
    ['wait', 200], ['expect', { Blender: 0 }, 'Nothing happening: blender off.'],
    ['press', 'Blend_PB'], ['wait', 200], ['expect', { Blender: 0 }, 'Button held but no lid: blender must stay off.'],
    ['release', 'Blend_PB'], ['set', 'Lid_On', 1], ['wait', 200], ['expect', { Blender: 0 }, 'Lid on but nobody pressing the button: off.'],
    ['press', 'Blend_PB'], ['wait', 200], ['expect', { Blender: 1 }, 'Lid on AND button held: blend!'],
    ['release', 'Blend_PB'], ['wait', 200], ['expect', { Blender: 0 }, 'Let go: off.']
  ]
},
{
  id: 'int-doorbell', week: 0, kind: 'guided',
  title: 'Front Door or Back Door',
  from: 'Dale, Maintenance Supervisor',
  story: "One doorbell, two buttons: one at the front door, one at the back. Either one should ring it. For OR you need a second path for power to take, side by side with the first one. That's called a branch.",
  goal: ['FRONT DOOR rings the bell.', 'BACK DOOR rings the bell.', 'Neither pressed: quiet.'],
  learn: [
    { sym: '┬ ┴', name: 'Branch = OR', text: 'A second pipe next to the first one. Water gets through if EITHER pipe is open.' }
  ],
  io: {
    in: [
      { tag: 'Front_PB', label: 'FRONT DOOR', kind: 'pb', color: 'blue' },
      { tag: 'Back_PB', label: 'BACK DOOR', kind: 'pb', color: 'blue' }
    ],
    out: [{ tag: 'Doorbell', label: 'DOORBELL', kind: 'horn' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 3,
  hint: 'Follow the bubbles. Tap "Guide" to start them over.',
  done: "Ding dong. Branches are how you give the PLC more than one way to say yes.",
  guide: [
    { say: 'You want: <b>IF</b> front <b>OR</b> back is pressed, <b>THEN</b> ring the doorbell.', at: '.lad' },
    ...put(0, 0, 0, 'XIC', 'Front_PB', 'Tap the <b>first box</b>.', null, 'Tap <b>Front_PB</b>.'),
    { say: 'Now make a second path. Tap <b>+ Branch</b> on the rung.', at: '.rb[data-a="br+"][data-r="0"]', until: g => g.branches(0) > 0 },
    { say: 'A new row opened up under the rung. Power can go along the top <b>or</b> drop down and go along this row.', at: '.lad' },
    ...put(0, 1, 0, 'XIC', 'Back_PB', 'Tap the box right <b>under</b> Front_PB.', null, 'Tap <b>Back_PB</b>.'),
    { say: 'See the two little lines connecting the branch to the rung? That\'s the second pipe.', at: C(0, 1, 0) },
    ...put(0, 0, OUT, 'OTE', 'Doorbell', 'Tap the <b>output box</b> at the far right.', null, 'Tap <b>Doorbell</b>.'),
    ...RUN,
    { say: 'Hold <b>FRONT DOOR</b>. Power takes the top path.', at: IN('Front_PB'), until: g => g.out('Doorbell') && g.pressed('Front_PB') },
    { say: 'Let go, then hold <b>BACK DOOR</b>. Power takes the bottom path.', at: IN('Back_PB'), until: g => g.out('Doorbell') && g.pressed('Back_PB') && !g.pressed('Front_PB') },
    ...COMMISSION
  ],
  tests: [
    ['wait', 200], ['expect', { Doorbell: 0 }, 'Nobody at the door: quiet.'],
    ['press', 'Front_PB'], ['wait', 200], ['expect', { Doorbell: 1 }, 'FRONT DOOR rings the bell.'],
    ['release', 'Front_PB'], ['wait', 200], ['expect', { Doorbell: 0 }, 'Let go: quiet.'],
    ['press', 'Back_PB'], ['wait', 200], ['expect', { Doorbell: 1 }, 'BACK DOOR rings the bell too.'],
    ['release', 'Back_PB'], ['wait', 200], ['expect', { Doorbell: 0 }, 'Let go: quiet.']
  ]
},
{
  id: 'int-fan', week: 0, kind: 'guided',
  title: 'The Memory Trick',
  from: 'Dale, Maintenance Supervisor',
  story: "Last one, and it's the most important trick in ladder logic. A bathroom fan with an ON button and an OFF button. Push ON once, let go, and the fan KEEPS running. Push OFF and it stops. But a button is only ON while you're holding it... so how does the PLC remember? The fan remembers itself.",
  goal: ['Push FAN ON and let go: the fan keeps running.', 'Push FAN OFF: the fan stops and stays stopped.'],
  learn: [
    { sym: '┤M├', name: 'An output can be a contact too', text: "You can put the fan's own name on a contact. Once the fan is on, that contact is on, so it holds the fan on by itself. This is called a seal-in." }
  ],
  io: {
    in: [
      { tag: 'Fan_On_PB', label: 'FAN ON', kind: 'pb', color: 'green' },
      { tag: 'Fan_Off_PB', label: 'FAN OFF', kind: 'pb', color: 'red' }
    ],
    out: [{ tag: 'Bath_Fan', label: 'FAN', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 4,
  hint: 'Follow the bubbles. Tap "Guide" to start them over.',
  done: "That's a start/stop circuit. You'll find one on just about every motor in this building. Intern week's over. You're ready for real work orders. Week 1 starts on the list.",
  guide: [
    { say: 'Start with the ON button, same as always.', at: '.lad' },
    ...put(0, 0, 0, 'XIC', 'Fan_On_PB', 'Tap the <b>first box</b>.', null, 'Tap <b>Fan_On_PB</b>.'),
    ...put(0, 0, OUT, 'OTE', 'Bath_Fan', 'Tap the <b>output box</b>.', null, 'Tap <b>Bath_Fan</b>.'),
    ...RUN,
    { say: 'Press <b>FAN ON</b> and let go. Watch: the fan only runs while you hold it. That\'s the problem.', at: IN('Fan_On_PB'), until: g => g.was('Bath_Fan') && !g.out('Bath_Fan') },
    { say: 'Here\'s the trick. Flip back to <b>PROG</b> so we can change the program.', at: '#mProg', until: g => g.mode === 'prog' },
    { say: 'Tap <b>+ Branch</b> to add a second path around the ON button.', at: '.rb[data-a="br+"][data-r="0"]', until: g => g.branches(0) > 0 },
    ...put(0, 1, 0, 'XIC', 'Bath_Fan', 'Tap the box <b>under</b> Fan_On_PB.', null, 'Now tap <b>Bath_Fan</b>. Yes, the fan itself! "IF the ON button is pressed OR the fan is already running, keep the fan on."'),
    ...put(0, 0, 1, 'XIO', 'Fan_Off_PB', 'Now the OFF button. Tap the <b>second box</b> on the top row, after where the branch joins back in.', '<b>|/| XIO</b>: "the OFF button is NOT pressed".', 'Tap <b>Fan_Off_PB</b>.'),
    { say: 'Read it out loud: <b>IF</b> (ON pressed <b>OR</b> fan already running) <b>AND</b> OFF not pressed, <b>THEN</b> fan on.', at: '.lad' },
    ...RUN,
    { say: 'Press <b>FAN ON</b> and let go.', at: IN('Fan_On_PB'), until: g => g.out('Bath_Fan') && !g.pressed('Fan_On_PB') },
    { say: 'It stays on! Look at the ladder: power is going through the bottom path now, through the fan\'s own contact. The fan is holding itself on. Now press <b>FAN OFF</b>.', at: IN('Fan_Off_PB'), until: g => !g.out('Bath_Fan') },
    { say: 'OFF breaks the path, the fan stops, and the memory is gone. It stays off until someone presses ON again.', at: '.lad' },
    ...COMMISSION
  ],
  tests: [
    ['tap', 'Fan_On_PB'], ['wait', 500], ['expect', { Bath_Fan: 1 }, 'Push FAN ON and let go: the fan should keep running.'],
    ['wait', 1000], ['expect', { Bath_Fan: 1 }, 'A second later it should still be running.'],
    ['tap', 'Fan_Off_PB'], ['wait', 500], ['expect', { Bath_Fan: 0 }, 'FAN OFF stops it, and it stays stopped after you let go.'],
    ['tap', 'Fan_On_PB'], ['wait', 300], ['expect', { Bath_Fan: 1 }, 'FAN ON starts it again.']
  ]
},

/* ------------------------------------------------------------ WEEK 1 */
{
  id: 'lamp-test', week: 1, kind: 'build', open: true,
  title: 'Lights On',
  from: 'Dale, Maintenance Supervisor',
  story: "Welcome aboard. Somebody wiped the PLC on Dock 4 over the weekend and now the lamp test button does nothing. The drivers lean on it to make sure the dock light works before they back in. Your first job's an easy one. Don't overthink it.",
  goal: ['Hold LAMP TEST and the dock light comes on.', 'Let go and it goes off.'],
  learn: [
    { sym: '| |', name: 'XIC · Examine If Closed', text: 'True when that input is ON. Read it as "is the button pressed?"' },
    { sym: '( )', name: 'OTE · Output Energize', text: 'Turns the output ON while the rung is true, OFF when it is not.' }
  ],
  io: {
    in: [{ tag: 'Lamp_Test_PB', label: 'LAMP TEST', kind: 'pb', color: 'black' }],
    out: [{ tag: 'Dock_Light', label: 'DOCK LIGHT', kind: 'lamp', color: 'amber' }]
  },
  tools: ['XIC', 'OTE'], par: 2,
  hint: 'Tap the first box on Rung 0, pick XIC and Lamp_Test_PB. Then tap the output box at the far right, pick OTE and Dock_Light.',
  done: "Light works. Driver gave it a thumbs up. That's one.",
  tests: [
    ['wait', 200], ['expect', { Dock_Light: 0 }, 'Nobody touched anything yet, so the dock light should be off.'],
    ['press', 'Lamp_Test_PB'], ['wait', 200], ['expect', { Dock_Light: 1 }, 'Holding LAMP TEST should turn the dock light on.'],
    ['release', 'Lamp_Test_PB'], ['wait', 200], ['expect', { Dock_Light: 0 }, 'Letting go of LAMP TEST should turn the light back off.']
  ]
},
{
  id: 'door-beacon', week: 1, kind: 'build',
  title: 'Backwards Day',
  from: 'Dale, Maintenance Supervisor',
  story: "Safety wants an amber beacon over Door 7 that's lit any time the overhead door is NOT closed. There's a limit switch at the bottom of the door track. It's ON when the door is all the way down. So you need the light on when the switch is off. Backwards from the last one.",
  goal: ['Door open (switch OFF): beacon ON.', 'Door closed (switch ON): beacon OFF.'],
  learn: [
    { sym: '|/|', name: 'XIO · Examine If Open', text: 'True when that input is OFF. Read it as "is the switch NOT made?"' }
  ],
  io: {
    in: [{ tag: 'Door_Closed_LS', label: 'DOOR', kind: 'ls', on: 'Closed', off: 'Open' }],
    out: [{ tag: 'Door_Beacon', label: 'BEACON', kind: 'lamp', color: 'amber' }]
  },
  tools: ['XIC', 'XIO', 'OTE'], par: 2,
  hint: 'XIO Door_Closed_LS, then OTE Door_Beacon. XIO is true when the switch is off.',
  done: "Forklift guys can see it from the back of the building. Nice.",
  tests: [
    ['wait', 200], ['expect', { Door_Beacon: 1 }, 'The door starts open (limit switch OFF), so the beacon should be on.'],
    ['set', 'Door_Closed_LS', 1], ['wait', 200], ['expect', { Door_Beacon: 0 }, 'With the door closed (limit switch ON), the beacon should be off.'],
    ['set', 'Door_Closed_LS', 0], ['wait', 200], ['expect', { Door_Beacon: 1 }, 'When the door opens again, the beacon should come back on.']
  ]
},
{
  id: 'two-hand', week: 1, kind: 'build',
  title: 'Keep All Ten Fingers',
  from: 'Dale, Maintenance Supervisor',
  story: "The strapping press in shipping needs two-hand control. One button on each side, far enough apart you can't hit both with one hand. The press only strokes while BOTH are held. Legal says I have to tell you this one matters.",
  goal: ['Press strokes only while LEFT and RIGHT are both held.', 'Either one alone does nothing.'],
  learn: [
    { sym: '| | | |', name: 'Series = AND', text: 'Contacts side by side on the same line must ALL be true for power to get through.' }
  ],
  io: {
    in: [
      { tag: 'Left_PB', label: 'LEFT', kind: 'pb', color: 'green' },
      { tag: 'Right_PB', label: 'RIGHT', kind: 'pb', color: 'green' }
    ],
    out: [{ tag: 'Press_Stroke', label: 'PRESS', kind: 'sol' }]
  },
  tools: ['XIC', 'XIO', 'OTE'], par: 3,
  hint: 'Two XICs in a row on the same rung: Left_PB then Right_PB, then OTE Press_Stroke.',
  done: "Tried it with my elbow and my hand. Couldn't cheat it. Good.",
  tests: [
    ['wait', 200], ['expect', { Press_Stroke: 0 }, 'With nothing pressed, the press should stay up.'],
    ['press', 'Left_PB'], ['wait', 200], ['expect', { Press_Stroke: 0 }, 'LEFT alone should NOT stroke the press.'],
    ['release', 'Left_PB'], ['press', 'Right_PB'], ['wait', 200], ['expect', { Press_Stroke: 0 }, 'RIGHT alone should NOT stroke the press.'],
    ['press', 'Left_PB'], ['wait', 200], ['expect', { Press_Stroke: 1 }, 'LEFT and RIGHT held together should stroke the press.'],
    ['release', 'Left_PB'], ['wait', 200], ['expect', { Press_Stroke: 0 }, 'Letting go of either button should stop the press.']
  ]
},
{
  id: 'call-light', week: 1, kind: 'build',
  title: 'Either Way',
  from: 'Dale, Maintenance Supervisor',
  story: "Receiving has two dock bays and one call light up by the office. Bay 1 has a call button, Bay 2 has a call button. Either one should light it up so the lead knows somebody needs a hand. This is where you learn branches.",
  goal: ['BAY 1 or BAY 2 (or both) lights the call light.', 'Nothing pressed, light off.'],
  learn: [
    { sym: '┤├ over ┤├', name: 'Branch = OR', text: 'Tap "+ Branch" on a rung to open a second row. Contacts on the branch run in parallel with the main row. Power gets through if EITHER path is true.' }
  ],
  io: {
    in: [
      { tag: 'Bay1_Call_PB', label: 'BAY 1', kind: 'pb', color: 'blue' },
      { tag: 'Bay2_Call_PB', label: 'BAY 2', kind: 'pb', color: 'blue' }
    ],
    out: [{ tag: 'Call_Light', label: 'CALL', kind: 'lamp', color: 'blue' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 3,
  hint: 'XIC Bay1_Call_PB in the first box. Tap "+ Branch", then put XIC Bay2_Call_PB in the box right under it. Output: OTE Call_Light.',
  done: "Lead says the light hasn't been this useful in years. Don't let it go to your head.",
  tests: [
    ['wait', 200], ['expect', { Call_Light: 0 }, 'Nobody is calling, so the light should be off.'],
    ['press', 'Bay1_Call_PB'], ['wait', 200], ['expect', { Call_Light: 1 }, 'BAY 1 alone should light the call light.'],
    ['release', 'Bay1_Call_PB'], ['wait', 200], ['expect', { Call_Light: 0 }, 'The light should go off when BAY 1 is let go.'],
    ['press', 'Bay2_Call_PB'], ['wait', 200], ['expect', { Call_Light: 1 }, 'BAY 2 alone should light the call light.'],
    ['press', 'Bay1_Call_PB'], ['wait', 200], ['expect', { Call_Light: 1 }, 'Both pressed should still light it.'],
    ['release', 'Bay1_Call_PB'], ['release', 'Bay2_Call_PB'], ['wait', 200], ['expect', { Call_Light: 0 }, 'Both let go: light off.']
  ]
},
/* ------------------------------------------------------------ WEEK 2 */
{
  id: 'seal-in', week: 2, kind: 'build',
  title: 'Make It Stick',
  from: 'Dale, Maintenance Supervisor',
  story: "Takeaway conveyor 3. Operators have been standing there holding the START button all shift because the program only runs it while the button's pressed. Make it so one push starts it and it stays running. Yes, I know there's no stop. The stop is tomorrow's ticket. Today the stop is the disconnect.",
  goal: ['Push and release START: the conveyor starts and keeps running.'],
  learn: [
    { sym: '┤├ ║ ┤M├', name: 'Seal-in (latching) circuit', text: "An output's own tag can be used as a contact. Put XIC Conveyor_Motor on a branch around START, and once the motor is on it holds itself on." }
  ],
  io: {
    in: [{ tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' }],
    out: [{ tag: 'Conveyor_Motor', label: 'CONV 3', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 3,
  hint: 'XIC Start_PB, then a branch under it with XIC Conveyor_Motor. Output: OTE Conveyor_Motor.',
  done: "Operator shook my hand. First time that's happened in this building.",
  tests: [
    ['wait', 200], ['expect', { Conveyor_Motor: 0 }, 'The conveyor should be stopped until someone presses START.'],
    ['tap', 'Start_PB'], ['wait', 500], ['expect', { Conveyor_Motor: 1 }, 'After a quick push of START and letting go, the conveyor should keep running.'],
    ['wait', 2000], ['expect', { Conveyor_Motor: 1 }, 'Two seconds later it should still be running.']
  ]
},
{
  id: 'stop-pb', week: 2, kind: 'build',
  title: 'Stop Right There',
  from: 'Dale, Maintenance Supervisor',
  story: "Told you. Conveyor 3 needs a STOP button now. I loaded yesterday's rung for you. Add the stop so a push of STOP kills it, and it stays off until someone hits START again. If somebody leans on START and STOP at the same time, STOP wins. Always.",
  goal: ['START starts and seals in.', 'STOP stops it, and it stays stopped.', 'STOP wins over START.'],
  learn: [
    { sym: '|/|', name: 'Stop in series', text: 'Put the stop where it breaks the whole rung, including the seal-in path, so nothing can hold the motor on while STOP is pressed.' }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pb', color: 'red' }
    ],
    out: [{ tag: 'Conveyor_Motor', label: 'CONV 3', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 4,
  start: [{ m: ['XIC Start_PB'], b: [['XIC Conveyor_Motor']], o: 'OTE Conveyor_Motor' }],
  hint: 'Add XIO Stop_PB in the second box on the main row, to the right of where the branch rejoins.',
  done: "That's a start/stop circuit. You'll write about ten thousand of those in your life. That was number one.",
  tests: [
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1 }, 'START should start the conveyor and keep it running.'],
    ['tap', 'Stop_PB'], ['wait', 500], ['expect', { Conveyor_Motor: 0 }, 'A push of STOP should stop the conveyor and keep it stopped after you let go.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1 }, 'START should restart it after a stop.'],
    ['press', 'Stop_PB'], ['press', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'With STOP and START both held, STOP has to win.'],
    ['release', 'Start_PB'], ['release', 'Stop_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'After letting both go, the conveyor should still be stopped.']
  ]
},
{
  id: 'fail-safe', week: 2, kind: 'debug',
  title: 'Fail-Safe',
  from: 'Dale, Maintenance Supervisor',
  story: "Electrician rewired the conveyor 3 stop button normally closed. That's code. If a wire falls off, the machine has to stop instead of running with no way to stop it. Problem is, now the conveyor won't start at all. Your program's still from yesterday. Fix it.",
  goal: ['START starts, STOP stops, like before.', 'The STOP button is now wired N.C.: its input is ON when nobody is pushing it.', 'If the STOP wire breaks, the conveyor must stop and refuse to start.'],
  learn: [
    { sym: '| |', name: 'N.C. stop buttons', text: 'A normally closed stop sends ON to the PLC until someone pushes it. So "OK to run" is XIC Stop_PB, not XIO. Real panels wire stops this way so a broken wire acts like a pushed stop.' }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pbnc', color: 'red' }
    ],
    out: [{ tag: 'Conveyor_Motor', label: 'CONV 3', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 4,
  start: [{ m: ['XIC Start_PB', 'XIO Stop_PB'], b: [['XIC Conveyor_Motor']], o: 'OTE Conveyor_Motor' }],
  hint: 'Switch to RUN and watch the STOP contact. With nobody touching STOP it never lights, so the rung can never be true. Change XIO Stop_PB to XIC Stop_PB.',
  done: "Pulled the wire off the stop myself to check. Conveyor dropped right out. That's how it's supposed to work.",
  tests: [
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1 }, 'START should start the conveyor (remember, STOP is now ON when nobody is touching it).'],
    ['tap', 'Stop_PB'], ['wait', 500], ['expect', { Conveyor_Motor: 0 }, 'Pushing STOP should stop it and it should stay stopped.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1 }, 'START should run it again.'],
    ['cut', 'Stop_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'Someone cut the wire to STOP. The conveyor has to stop.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'With the STOP wire broken, START must not be able to run it.']
  ]
},
{
  id: 'fault-latch', week: 2, kind: 'build',
  title: 'Latch & Unlatch',
  from: 'Dale, Maintenance Supervisor',
  story: "The compactor motor trips its overload a couple times a week, resets itself in a minute, and nobody ever knows it happened. I want a FAULT light that comes on when the overload trips and STAYS on until someone walks over and hits RESET. Use latches for this one.",
  goal: ['Overload trips (even for a moment): FAULT light on and stays on.', 'RESET turns it off.'],
  learn: [
    { sym: '(L)', name: 'OTL · Output Latch', text: 'When the rung is true, turns the bit ON. When the rung goes false it does NOTHING, so the bit stays on.' },
    { sym: '(U)', name: 'OTU · Output Unlatch', text: 'When the rung is true, turns the bit OFF. Latches need an unlatch somewhere or they stay on forever.' }
  ],
  io: {
    in: [
      { tag: 'OL_Tripped', label: 'OVERLOAD', kind: 'pb', color: 'yellow', note: 'tap to trip' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [{ tag: 'Fault_Light', label: 'FAULT', kind: 'lamp', color: 'red' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'BRANCH'], par: 4,
  hint: 'Two rungs. Rung 0: XIC OL_Tripped, OTL Fault_Light. Rung 1: XIC Reset_PB, OTU Fault_Light.',
  done: "Light was on this morning when I came in. So now we know. Thanks, I think.",
  tests: [
    ['wait', 200], ['expect', { Fault_Light: 0 }, 'No fault yet, so the light should be off.'],
    ['tap', 'OL_Tripped'], ['wait', 1000], ['expect', { Fault_Light: 1 }, 'After the overload trips and resets itself, the FAULT light should stay on.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Fault_Light: 0 }, 'RESET should turn the FAULT light off.'],
    ['tap', 'OL_Tripped'], ['wait', 300], ['expect', { Fault_Light: 1 }, 'A second trip should light it again.']
  ]
},
{
  id: 'double-coil', week: 2, kind: 'debug',
  title: 'Who Wrote This?',
  from: 'Dale, Maintenance Supervisor',
  story: "Night shift added a remote horn button on the forklift so drivers can warn people at the blind corner. Remote works great. But now the HORN button on the wall panel does nothing. Night shift swears they didn't touch the wall button rung. Technically true.",
  goal: ['Wall HORN button sounds the horn while held.', 'Forklift REMOTE sounds the horn while held.'],
  learn: [
    { sym: '( ) ( )', name: 'Double coil', text: 'The PLC scans top to bottom. If two rungs both OTE the same tag, the LAST one wins every scan. Combine the conditions into one rung with a branch.' }
  ],
  io: {
    in: [
      { tag: 'Horn_PB', label: 'WALL', kind: 'pb', color: 'black' },
      { tag: 'Remote_Horn', label: 'REMOTE', kind: 'pb', color: 'yellow' }
    ],
    out: [{ tag: 'Corner_Horn', label: 'HORN', kind: 'horn' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'BRANCH'], par: 3,
  start: [
    { m: ['XIC Horn_PB'], o: 'OTE Corner_Horn' },
    { m: ['XIC Remote_Horn'], o: 'OTE Corner_Horn' }
  ],
  hint: 'Put XIC Remote_Horn on a branch under XIC Horn_PB on Rung 0, then delete Rung 1.',
  done: "Both buttons honk. Night shift owes you a coffee. They won't pay up, but they owe you.",
  tests: [
    ['wait', 200], ['expect', { Corner_Horn: 0 }, 'Quiet until someone presses a button.'],
    ['press', 'Horn_PB'], ['wait', 200], ['expect', { Corner_Horn: 1 }, 'The wall HORN button should sound the horn.'],
    ['release', 'Horn_PB'], ['wait', 200], ['expect', { Corner_Horn: 0 }, 'Horn off when the wall button is let go.'],
    ['press', 'Remote_Horn'], ['wait', 200], ['expect', { Corner_Horn: 1 }, 'The forklift REMOTE should still sound the horn.'],
    ['release', 'Remote_Horn'], ['wait', 200], ['expect', { Corner_Horn: 0 }, 'Horn off when the remote is let go.']
  ]
},
/* ------------------------------------------------------------ WEEK 3 */
{
  id: 'fan-delay', week: 3, kind: 'build',
  title: 'Wait For It',
  from: 'Dale, Maintenance Supervisor',
  story: "Battery charging room. When the charger switch goes on, the exhaust fan has to run, but if they both start at the same instant they trip the breaker. Start the fan 3 seconds after the charger switch goes on. Switch off, fan off right away.",
  goal: ['Charger switch ON: fan starts 3 seconds later.', 'Switch OFF: fan stops right away and the delay starts over next time.'],
  learn: [
    { sym: '[TON]', name: 'TON · Timer On Delay', text: 'While its rung is true it counts up toward the preset. When it gets there, .DN (done) turns on. If the rung goes false, it resets to zero.' },
    { sym: '.DN .TT', name: 'Timer bits', text: '.DN = done timing. .TT = timing right now. .EN = rung is true. Use them as contacts on other rungs.' }
  ],
  io: {
    in: [{ tag: 'Charger_Sel', label: 'CHARGER', kind: 'sel', on: 'On', off: 'Off' }],
    out: [{ tag: 'Exhaust_Fan', label: 'EXHAUST', kind: 'motor' }],
    timers: ['Fan_Delay']
  },
  tools: ['XIC', 'XIO', 'OTE', 'TON', 'BRANCH'], par: 4,
  hint: 'Rung 0: XIC Charger_Sel, TON Fan_Delay with a 3 second preset. Rung 1: XIC Fan_Delay.DN, OTE Exhaust_Fan.',
  done: "Breaker held. You're getting the hang of this.",
  tests: [
    ['set', 'Charger_Sel', 1], ['wait', 2000], ['expect', { Exhaust_Fan: 0 }, 'Two seconds after the switch goes on is too early. The fan should still be off.'],
    ['wait', 1500], ['expect', { Exhaust_Fan: 1 }, 'By 3.5 seconds the fan should be running.'],
    ['set', 'Charger_Sel', 0], ['wait', 200], ['expect', { Exhaust_Fan: 0 }, 'Switch off: the fan should stop right away.'],
    ['set', 'Charger_Sel', 1], ['wait', 1500], ['expect', { Exhaust_Fan: 0 }, 'Switched back on, the 3 second delay should start over from zero.'],
    ['wait', 2000], ['expect', { Exhaust_Fan: 1 }, 'And then the fan comes on again.']
  ]
},
{
  id: 'never-done', week: 3, kind: 'debug',
  title: 'The Timer That Never Times',
  from: 'Dale, Maintenance Supervisor',
  story: "Same job as the battery room, different building. A contractor wrote this one and left. Charger switch goes on, the fan never starts. He swore up and down that the timer is broken. Timers don't break. Go see what he did.",
  goal: ['Charger switch ON: fan starts 3 seconds later.', 'Switch OFF: fan off right away.'],
  learn: [
    { sym: '↻', name: 'Chicken and egg', text: 'If a rung needs its own result to get started, it never starts. In RUN mode, watch which contact stays white.' }
  ],
  io: {
    in: [{ tag: 'Charger_Sel', label: 'CHARGER', kind: 'sel', on: 'On', off: 'Off' }],
    out: [{ tag: 'Exhaust_Fan', label: 'EXHAUST', kind: 'motor' }],
    timers: ['Fan_Delay']
  },
  tools: ['XIC', 'XIO', 'OTE', 'TON', 'BRANCH'], par: 4,
  start: [
    { m: ['XIC Charger_Sel', 'XIC Exhaust_Fan'], o: 'TON Fan_Delay 3' },
    { m: ['XIC Fan_Delay.DN'], o: 'OTE Exhaust_Fan' }
  ],
  hint: 'The timer only runs if the fan is already on, and the fan only comes on when the timer is done. Remove XIC Exhaust_Fan from Rung 0.',
  done: "Contractor's invoice says 'timer replacement'. I'm not paying that.",
  tests: [
    ['set', 'Charger_Sel', 1], ['wait', 2000], ['expect', { Exhaust_Fan: 0 }, 'Two seconds in, the fan should still be off.'],
    ['wait', 1500], ['expect', { Exhaust_Fan: 1 }, 'By 3.5 seconds the fan should be running.'],
    ['set', 'Charger_Sel', 0], ['wait', 200], ['expect', { Exhaust_Fan: 0 }, 'Switch off: fan off right away.']
  ]
},
{
  id: 'warn-horn', week: 3, kind: 'build',
  title: 'Heads Up',
  from: 'Dale, Maintenance Supervisor',
  story: "OSHA came through. Any conveyor that starts where people walk needs a warning horn before it moves. Conveyor 5: push START, the horn blows for 3 seconds, THEN the conveyor runs and the horn shuts up. STOP kills everything, any time, even in the middle of the horn. Stop is N.C. like it should be. You get an internal bit to use as a 'start requested' memory.",
  goal: ['START: horn sounds for 3 seconds, then the conveyor runs (and keeps running).', 'Horn is off once the conveyor is running.', 'STOP stops everything, even during the horn.'],
  learn: [
    { sym: 'B', name: 'Internal bits', text: "Tags that aren't wired to anything. Use one like an output that only the program can see, e.g. seal in Start_Request, then build everything else off it." }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pbnc', color: 'red' }
    ],
    out: [
      { tag: 'Warn_Horn', label: 'HORN', kind: 'horn' },
      { tag: 'Conveyor_Motor', label: 'CONV 5', kind: 'motor' }
    ],
    bits: ['Start_Request'],
    timers: ['Horn_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'BRANCH'], par: 10,
  hint: 'Rung 0: seal in Start_Request (START with a Start_Request branch, then XIC Stop_PB). Rung 1: XIC Start_Request, TON Horn_TMR 3s. Rung 2: XIC Horn_TMR.TT, OTE Warn_Horn. Rung 3: XIC Horn_TMR.DN, OTE Conveyor_Motor.',
  done: "OSHA guy stood there and timed it with his phone. Three seconds. He looked disappointed he couldn't write us up.",
  tests: [
    ['wait', 200], ['expect', { Warn_Horn: 0, Conveyor_Motor: 0 }, 'Everything should be off before START.'],
    ['tap', 'Start_PB'], ['wait', 500], ['expect', { Warn_Horn: 1, Conveyor_Motor: 0 }, 'Right after START, the horn should be sounding and the conveyor should NOT be moving yet.'],
    ['wait', 2000], ['expect', { Warn_Horn: 1, Conveyor_Motor: 0 }, 'At about 2.8 seconds the horn should still be going.'],
    ['wait', 1000], ['expect', { Warn_Horn: 0, Conveyor_Motor: 1 }, 'After 3 seconds the conveyor should be running and the horn should be off.'],
    ['wait', 2000], ['expect', { Warn_Horn: 0, Conveyor_Motor: 1 }, 'The conveyor should keep running.'],
    ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Warn_Horn: 0, Conveyor_Motor: 0 }, 'STOP should stop the conveyor.'],
    ['wait', 4000], ['expect', { Warn_Horn: 0, Conveyor_Motor: 0 }, 'After a stop, nothing should restart on its own.'],
    ['tap', 'Start_PB'], ['wait', 1000], ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Warn_Horn: 0, Conveyor_Motor: 0 }, 'STOP during the horn should shut the horn off.'],
    ['wait', 3000], ['expect', { Warn_Horn: 0, Conveyor_Motor: 0 }, 'And the conveyor should not start after a STOP during the horn.']
  ]
},
{
  id: 'flasher', week: 3, kind: 'build',
  title: 'Blinky',
  from: 'Dale, Maintenance Supervisor',
  story: "A steady red light on a fault stack just looks like part of the building after a week. Make the high-temp beacon on the freezer FLASH. About one second on, one second off, for as long as the alarm switch is on. Two timers. They'll take turns resetting each other.",
  goal: ['Alarm ON: beacon flashes, about 1 second on and 1 second off.', 'Alarm OFF: beacon off.'],
  learn: [
    { sym: '⏱⏱', name: 'Two-timer flasher', text: "Timer A runs until it's done, which starts timer B. When B is done it resets A (put XIO B.DN in A's rung). A resets B. Round and round." }
  ],
  io: {
    in: [{ tag: 'Hi_Temp_Alarm', label: 'ALARM', kind: 'sel', on: 'On', off: 'Off' }],
    out: [{ tag: 'Alarm_Beacon', label: 'BEACON', kind: 'lamp', color: 'red' }],
    timers: ['On_TMR', 'Off_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'TON', 'BRANCH'], par: 7,
  hint: 'Rung 0: XIC Hi_Temp_Alarm, XIO Off_TMR.DN, TON On_TMR 1s. Rung 1: XIC On_TMR.DN, TON Off_TMR 1s. Rung 2: XIC On_TMR.DN, OTE Alarm_Beacon.',
  done: "Freezer guy says it's annoying. Annoying is the point.",
  tests: [
    ['wait', 300], ['expect', { Alarm_Beacon: 0 }, 'No alarm, no beacon.'],
    ['set', 'Hi_Temp_Alarm', 1],
    ['flash', 'Alarm_Beacon', 7000, 600, 1600, 'With the alarm on, the beacon should blink about 1 second on and 1 second off.'],
    ['set', 'Hi_Temp_Alarm', 0], ['wait', 300], ['expect', { Alarm_Beacon: 0 }, 'Alarm off: the beacon should go dark.']
  ]
},
/* ------------------------------------------------------------ WEEK 4 */
{
  id: 'box-count', week: 4, kind: 'build',
  title: "Count 'Em",
  from: 'Dale, Maintenance Supervisor',
  story: "Pack-out station 2. There's a photo eye on the conveyor. Every box that goes by blocks it for a second. After 5 boxes the operator needs to close up the case, so light the CASE FULL light at 5. They hit RESET when the new case is in. A box sitting in front of the eye is still just one box.",
  goal: ['Count boxes on the photo eye.', 'CASE FULL light on at 5 boxes.', 'RESET clears the count and the light.'],
  learn: [
    { sym: '[CTU]', name: 'CTU · Count Up', text: 'Adds 1 every time its rung goes from false to true. Holding it true does not keep counting. .DN turns on when the count reaches the preset.' },
    { sym: '(RES)', name: 'RES · Reset', text: 'Puts a counter (or timer) back to zero when its rung is true.' }
  ],
  io: {
    in: [
      { tag: 'Box_Eye', label: 'PHOTO EYE', kind: 'eye' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [{ tag: 'Case_Full', label: 'CASE FULL', kind: 'lamp', color: 'green' }],
    counters: ['Box_CTR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'CTU', 'RES', 'BRANCH'], par: 6,
  hint: 'Rung 0: XIC Box_Eye, CTU Box_CTR preset 5. Rung 1: XIC Box_CTR.DN, OTE Case_Full. Rung 2: XIC Reset_PB, RES Box_CTR.',
  done: "Case counts were off by one or two all last month. Not anymore.",
  tests: [
    ['tap', 'Box_Eye', 4], ['wait', 200], ['expect', { Case_Full: 0 }, 'After 4 boxes, CASE FULL should still be off.'],
    ['tap', 'Box_Eye'], ['wait', 200], ['expect', { Case_Full: 1 }, 'The 5th box should turn CASE FULL on.'],
    ['wait', 1000], ['expect', { Case_Full: 1 }, 'CASE FULL should stay on until RESET.'],
    ['tap', 'Reset_PB'], ['wait', 200], ['expect', { Case_Full: 0 }, 'RESET should clear the count and turn the light off.'],
    ['press', 'Box_Eye'], ['wait', 1500], ['release', 'Box_Eye'], ['wait', 150], ['tap', 'Box_Eye', 3], ['wait', 200], ['expect', { Case_Full: 0 }, 'A box parked in front of the eye counts once. That plus 3 more is 4, so still not full.'],
    ['tap', 'Box_Eye'], ['wait', 200], ['expect', { Case_Full: 1 }, 'And one more makes 5: full.']
  ]
},
{
  id: 'jam-detect', week: 4, kind: 'build',
  title: 'Jammed Up',
  from: 'Dale, Maintenance Supervisor',
  story: "Merge conveyor jams, the boxes keep piling in, and by the time anyone notices there's cardboard on the floor. Boxes normally zip past the jam eye in under a second. If the eye stays blocked for 2 seconds straight, call it a jam: JAM light on (and it stays on), conveyor stops. Operator clears it and hits RESET to get going again. Selector switch runs the conveyor.",
  goal: ['RUN selector on: conveyor runs.', 'Eye blocked 2 s straight: JAM light on and latched, conveyor stops.', 'RESET clears the jam and the conveyor runs again.'],
  learn: [
    { sym: 'TON + (L)', name: 'Putting it together', text: 'A timer can decide WHEN something happens, and a latch can remember THAT it happened.' }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Jam_Eye', label: 'JAM EYE', kind: 'eye' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [
      { tag: 'Conveyor_Motor', label: 'MERGE', kind: 'motor' },
      { tag: 'Jam_Light', label: 'JAM', kind: 'lamp', color: 'red' }
    ],
    timers: ['Jam_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'BRANCH'], par: 9,
  hint: 'Rung 0: XIC Jam_Eye, TON Jam_TMR 2s. Rung 1: XIC Jam_TMR.DN, OTL Jam_Light. Rung 2: XIC Reset_PB, OTU Jam_Light. Rung 3: XIC Run_Sel, XIO Jam_Light, OTE Conveyor_Motor.',
  done: "Two jams caught on second shift, no cardboard on the floor. I could get used to this.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300], ['expect', { Conveyor_Motor: 1, Jam_Light: 0 }, 'RUN on: the conveyor should run.'],
    ['tap', 'Jam_Eye', 4], ['wait', 300], ['expect', { Conveyor_Motor: 1, Jam_Light: 0 }, 'Boxes passing normally should not call a jam.'],
    ['press', 'Jam_Eye'], ['wait', 1500], ['expect', { Conveyor_Motor: 1, Jam_Light: 0 }, 'Blocked for 1.5 seconds is not a jam yet.'],
    ['wait', 1000], ['expect', { Conveyor_Motor: 0, Jam_Light: 1 }, 'Blocked for 2.5 seconds is a jam: JAM light on, conveyor stopped.'],
    ['release', 'Jam_Eye'], ['wait', 1000], ['expect', { Conveyor_Motor: 0, Jam_Light: 1 }, 'Clearing the box is not enough. JAM should stay on and the conveyor stays stopped until RESET.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1, Jam_Light: 0 }, 'RESET should clear the jam light and the conveyor should run again.'],
    ['set', 'Run_Sel', 0], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'RUN off: conveyor off.']
  ]
},
/* ------------------------------------------------------------ WEEK 5 */
{
  id: 'case-packer', week: 5, kind: 'build',
  title: 'The Case Packer',
  from: 'Dale, Maintenance Supervisor',
  story: "Big one. The new case packer cell. Conveyor brings boxes past a photo eye. Count 6. On the 6th, stop the conveyor and fire the pusher to shove the row into the case. Hold the pusher out for 2 seconds, then pull it back, reset the count, and start the conveyor again on its own. Over and over, all shift, as long as the RUN switch is on. The plant manager's coming to watch on Friday. No pressure.",
  goal: ['RUN on: conveyor runs.', '6th box: conveyor stops, pusher out for 2 seconds.', 'Then pusher back, count reset, conveyor restarts by itself.', 'Repeats forever.'],
  learn: [
    { sym: '★', name: 'Boss level', text: "Everything from the last four weeks. Plan it on paper first: what starts the push, what ends it, and what resets the count." }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Box_Eye', label: 'PHOTO EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Conveyor_Motor', label: 'INFEED', kind: 'motor' },
      { tag: 'Pusher_Sol', label: 'PUSHER', kind: 'sol' }
    ],
    bits: ['Pushing'],
    timers: ['Push_TMR'],
    counters: ['Box_CTR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'CTU', 'RES', 'BRANCH'], par: 11,
  hint: 'Rung 0: XIC Box_Eye, CTU Box_CTR 6. Rung 1: XIC Box_CTR.DN, TON Push_TMR 2s. Rung 2: XIC Push_TMR.TT, OTE Pusher_Sol. Rung 3: XIC Push_TMR.DN, RES Box_CTR. Rung 4: XIC Run_Sel, XIO Box_CTR.DN, OTE Conveyor_Motor.',
  done: "Plant manager watched it pack 40 cases, said 'huh', and walked off. From him that's a standing ovation. Good work this month.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300], ['expect', { Conveyor_Motor: 1, Pusher_Sol: 0 }, 'RUN on: the conveyor should run and the pusher should be back.'],
    ['tap', 'Box_Eye', 5], ['wait', 200], ['expect', { Conveyor_Motor: 1, Pusher_Sol: 0 }, 'After 5 boxes the conveyor should still be running.'],
    ['tap', 'Box_Eye'], ['wait', 300], ['expect', { Conveyor_Motor: 0, Pusher_Sol: 1 }, 'The 6th box should stop the conveyor and push the pusher out.'],
    ['wait', 1000], ['expect', { Conveyor_Motor: 0, Pusher_Sol: 1 }, 'About 1.5 seconds later the pusher should still be out.'],
    ['wait', 1000], ['expect', { Conveyor_Motor: 1, Pusher_Sol: 0 }, 'After 2 seconds the pusher should be back and the conveyor running again on its own.'],
    ['tap', 'Box_Eye', 5], ['wait', 200], ['expect', { Conveyor_Motor: 1, Pusher_Sol: 0 }, 'The count should have started over: 5 more boxes and it is still running.'],
    ['tap', 'Box_Eye'], ['wait', 300], ['expect', { Conveyor_Motor: 0, Pusher_Sol: 1 }, 'The next 6th box should fire the pusher again.'],
    ['wait', 2200], ['expect', { Conveyor_Motor: 1, Pusher_Sol: 0 }, 'And back to running.'],
    ['set', 'Run_Sel', 0], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'RUN off: conveyor off.']
  ]
},
/* ------------------------------------------------------------ WEEK 6 */
{
  id: 'speed-presets', week: 6, kind: 'build',
  title: 'Pick a Speed',
  from: 'Dale, Maintenance Supervisor',
  story: "The induction belt on the sorter runs off a VFD, and the drive takes its speed reference from an integer in the PLC called Speed_SP. Right now somebody has to plug in a laptop to change it. Operators want three buttons: SLOW puts it at 30 percent, MEDIUM at 60, FAST at 90. Welcome to numbers.",
  goal: ['SLOW: Speed_SP = 30.', 'MEDIUM: Speed_SP = 60.', 'FAST: Speed_SP = 90.', 'The number stays put after you let go.'],
  learn: [
    { sym: '[MOV]', name: 'MOV · Move', text: 'While its rung is true, copies the Source into the Destination. Source can be a typed-in number or another tag. The destination keeps the value after the rung goes false.' },
    { sym: '123', name: 'Integer tags', text: 'Not ON/OFF, a whole number. Speed setpoints, totals, recipe numbers. Watch them on the panel readout.' }
  ],
  io: {
    in: [
      { tag: 'Slow_PB', label: 'SLOW', kind: 'pb', color: 'blue' },
      { tag: 'Med_PB', label: 'MEDIUM', kind: 'pb', color: 'blue' },
      { tag: 'Fast_PB', label: 'FAST', kind: 'pb', color: 'blue' }
    ],
    out: [],
    ints: [{ tag: 'Speed_SP', label: 'SPEED SP %', start: 0 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'MOV', 'BRANCH'], par: 6,
  hint: 'Three rungs. Rung 0: XIC Slow_PB, MOV 30 into Speed_SP. Same for Med_PB with 60 and Fast_PB with 90.',
  done: "Operators changed speed six times before lunch. That's their problem now, not mine.",
  tests: [
    ['wait', 200], ['expectN', { Speed_SP: 0 }, 'Nobody has picked a speed yet, so the setpoint should still be 0.'],
    ['tap', 'Slow_PB'], ['wait', 300], ['expectN', { Speed_SP: 30 }, 'SLOW should set the speed to 30 and leave it there.'],
    ['tap', 'Fast_PB'], ['wait', 300], ['expectN', { Speed_SP: 90 }, 'FAST should set the speed to 90.'],
    ['tap', 'Med_PB'], ['wait', 300], ['expectN', { Speed_SP: 60 }, 'MEDIUM should set the speed to 60.'],
    ['press', 'Fast_PB'], ['wait', 1000], ['release', 'Fast_PB'], ['wait', 300], ['expectN', { Speed_SP: 90 }, 'Holding FAST should still just give 90.']
  ]
},
{
  id: 'runaway-total', week: 6, kind: 'debug',
  title: 'Runaway Total',
  from: 'Dale, Maintenance Supervisor',
  story: "Somebody added a case counter to the HMI over the weekend. According to the screen we shipped thirty-one thousand cases before 9 AM. We did not. One box goes past the eye and the number jumps by a dozen or more. Figure out what's going on and make it count one per box.",
  goal: ['Each box past the eye adds exactly 1 to CASES.', 'A box sitting in front of the eye still counts once.', 'RESET puts CASES back to 0.'],
  learn: [
    { sym: '↻100/s', name: 'The scan never stops', text: 'The PLC solves every rung over and over, about 100 times a second here. An ADD on a true rung adds every single scan, not once per box.' },
    { sym: '[ONS]', name: 'ONS · One Shot', text: 'Passes power for exactly ONE scan when the rung up to it turns true, then blocks until it goes false and true again. It needs its own spare bit to remember the last scan.' },
    { sym: '[ADD]', name: 'ADD', text: 'Destination = Source A + Source B, every scan the rung is true.' }
  ],
  io: {
    in: [
      { tag: 'Box_Eye', label: 'PHOTO EYE', kind: 'eye' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [],
    bits: ['Eye_ONS'],
    ints: [{ tag: 'Case_Total', label: 'CASES', start: 0 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'ADD', 'MOV', 'BRANCH'], par: 5,
  start: [
    { m: ['XIC Box_Eye'], o: 'ADD Case_Total 1 Case_Total' },
    { m: ['XIC Reset_PB'], o: 'MOV 0 Case_Total' }
  ],
  hint: 'Flip to RUN and hold the eye: the number keeps climbing. Put ONS Eye_ONS in the box right after XIC Box_Eye on Rung 0.',
  done: "Screen says 412 cases. Shipping says 412 cases. First time those two have agreed since I've worked here.",
  tests: [
    ['wait', 200], ['expectN', { Case_Total: 0 }, 'No boxes yet, so CASES should be 0.'],
    ['tap', 'Box_Eye', 3], ['wait', 200], ['expectN', { Case_Total: 3 }, 'Three boxes went past the eye. CASES should say 3.'],
    ['press', 'Box_Eye'], ['wait', 2000], ['release', 'Box_Eye'], ['wait', 200], ['expectN', { Case_Total: 4 }, 'A box parked in front of the eye for 2 seconds is still one box: 4.'],
    ['tap', 'Reset_PB'], ['wait', 200], ['expectN', { Case_Total: 0 }, 'RESET should set CASES back to 0.'],
    ['tap', 'Box_Eye', 2], ['wait', 200], ['expectN', { Case_Total: 2 }, 'And counting picks right back up: 2.']
  ]
},
{
  id: 'tank-fill', week: 6, kind: 'build',
  title: "Fill 'Er Up",
  from: 'Dale, Maintenance Supervisor',
  story: "The glue tank on the case sealer has a level transmitter, 0 to 100 percent, and the sealer pulls glue out of it all day. You get a fill pump. In AUTO, start the pump when the level drops below 30 and keep it running until the tank gets to 80. Then shut off and let it drain back down. Do NOT just turn it on below 30 and off above 30. The last guy did that and the pump starter chattered itself to death in a week.",
  goal: ['AUTO on: pump starts when the level drops below 30.', 'Pump keeps running until the level reaches 80, then stops.', 'Level stays between about 30 and 80 forever.', 'AUTO off: pump off.'],
  learn: [
    { sym: '[GRT] [LES]', name: 'Comparators', text: 'GRT (greater than), LES (less than), GEQ (≥), LEQ (≤), EQU (=), NEQ (≠). They sit in a condition box and are true when the comparison is true, like LES Tank_Level 30.' },
    { sym: '30↔80', name: 'Deadband', text: 'Start at one number, stop at a different one. Seal the pump in so it keeps running after the level climbs back over 30.' }
  ],
  io: {
    in: [
      { tag: 'Auto_Sel', label: 'AUTO', kind: 'sel', on: 'Auto', off: 'Off' },
      { tag: 'Tank_Level', label: 'GLUE TANK', kind: 'gauge', unit: '%', start: 50, rate: -4, by: { Fill_Pump: 10 }, min: 0, max: 100 }
    ],
    out: [{ tag: 'Fill_Pump', label: 'FILL PUMP', kind: 'motor' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'GRT', 'LES', 'GEQ', 'LEQ', 'EQU', 'NEQ', 'BRANCH'], par: 5,
  hint: 'One rung: XIC Auto_Sel, then LES Tank_Level 30 with a branch under it holding XIC Fill_Pump, then LES Tank_Level 80, then OTE Fill_Pump.',
  done: "Pump's cycling about twice a minute and the glue line hasn't run dry once. Starter sounds a lot happier too.",
  tests: [
    ['set', 'Auto_Sel', 1], ['wait', 3000], ['expect', { Fill_Pump: 0 }, 'The tank starts around half full. No reason to run the pump yet.'],
    ['wait', 3000], ['expect', { Fill_Pump: 1 }, 'The level dropped under 30. The pump should be filling.'],
    ['wait', 4000], ['expect', { Fill_Pump: 1 }, 'Level is climbing through the 50s. The pump should keep running all the way to 80, not stop at 31.'],
    ['wait', 5000], ['expect', { Fill_Pump: 0 }, 'The tank hit 80 a little while ago. The pump should be off and stay off until it drains back to 30.'],
    ['between', 'Tank_Level', 26, 83, 40000, 'Over the next 40 seconds the level should stay between about 30 and 80.'],
    ['set', 'Auto_Sel', 0], ['wait', 300], ['expect', { Fill_Pump: 0 }, 'AUTO off: the pump should be off.']
  ]
},
{
  id: 'almost-full', week: 6, kind: 'build',
  title: 'Heads Up, Almost Full',
  from: 'Dale, Maintenance Supervisor',
  story: "Pack-out 2 again. They like the CASE FULL light, but now the cases hold 12 and the operator wants a warning so they can have the next empty case ready. Light the amber ALMOST light at 10 and 11 boxes. At 12, amber goes off and green FULL comes on. RESET clears it all.",
  goal: ['Count boxes on the eye. Full at 12.', 'ALMOST light on at 10 and 11 only.', 'FULL light on at 12, and ALMOST is off.', 'RESET clears the count and both lights.'],
  learn: [
    { sym: '.ACC', name: 'Counter accumulator', text: "Box_CTR.ACC is the counter's current count as a number. Compare it with GEQ, LES and friends to do things before the counter is done." }
  ],
  io: {
    in: [
      { tag: 'Box_Eye', label: 'PHOTO EYE', kind: 'eye' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [
      { tag: 'Almost_Light', label: 'ALMOST', kind: 'lamp', color: 'amber' },
      { tag: 'Full_Light', label: 'FULL', kind: 'lamp', color: 'green' }
    ],
    counters: ['Box_CTR'],
    show: [{ tag: 'Box_CTR.ACC', label: 'COUNT' }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'CTU', 'RES', 'GRT', 'LES', 'GEQ', 'LEQ', 'EQU', 'NEQ', 'BRANCH'], par: 9,
  hint: 'Rung 0: XIC Box_Eye, CTU Box_CTR 12. Rung 1: GEQ Box_CTR.ACC 10, XIO Box_CTR.DN, OTE Almost_Light. Rung 2: XIC Box_CTR.DN, OTE Full_Light. Rung 3: XIC Reset_PB, RES Box_CTR.',
  done: "Operator says she's got the next case open before the light even goes green now. Line rate's up a couple cases an hour.",
  tests: [
    ['tap', 'Box_Eye', 9], ['wait', 200], ['expect', { Almost_Light: 0, Full_Light: 0 }, 'At 9 boxes, both lights should be off.'],
    ['tap', 'Box_Eye'], ['wait', 200], ['expect', { Almost_Light: 1, Full_Light: 0 }, 'At 10 boxes, ALMOST should come on.'],
    ['tap', 'Box_Eye'], ['wait', 200], ['expect', { Almost_Light: 1, Full_Light: 0 }, 'At 11 boxes, ALMOST should still be on.'],
    ['tap', 'Box_Eye'], ['wait', 200], ['expect', { Almost_Light: 0, Full_Light: 1 }, 'At 12 boxes: FULL on, ALMOST off.'],
    ['tap', 'Reset_PB'], ['wait', 200], ['expect', { Almost_Light: 0, Full_Light: 0 }, 'RESET should turn both lights off.'],
    ['tap', 'Box_Eye', 10], ['wait', 200], ['expect', { Almost_Light: 1, Full_Light: 0 }, 'After a reset, 10 more boxes should bring ALMOST back on.']
  ]
},
{
  id: 'speed-bump', week: 6, kind: 'build',
  title: 'Faster! No, Slower!',
  from: 'Dale, Maintenance Supervisor',
  story: "The sorter supervisor wants to tweak the induction speed himself instead of using the three presets. Give him FASTER and SLOWER buttons. Each push moves Speed_SP 10 percent. It starts at 50. Never above 100, never below 20, no matter how hard he leans on the button. He will lean on the button.",
  goal: ['Each push of FASTER adds 10. Each push of SLOWER takes 10 off.', 'Holding a button only counts once.', 'Never above 100. Never below 20.'],
  learn: [
    { sym: '[SUB]', name: 'SUB · Subtract', text: 'Destination = Source A − Source B. Same deal as ADD: every scan the rung is true.' },
    { sym: '★', name: 'Week 6 boss', text: 'One-shots so a push counts once, math to change the number, comparators to guard the limits.' }
  ],
  io: {
    in: [
      { tag: 'Faster_PB', label: 'FASTER', kind: 'pb', color: 'green' },
      { tag: 'Slower_PB', label: 'SLOWER', kind: 'pb', color: 'yellow' }
    ],
    out: [],
    bits: ['Up_ONS', 'Down_ONS'],
    ints: [{ tag: 'Speed_SP', label: 'SPEED SP %', start: 50 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'GRT', 'LES', 'GEQ', 'LEQ', 'EQU', 'NEQ', 'MOV', 'ADD', 'SUB', 'BRANCH'], par: 8,
  hint: 'Rung 0: XIC Faster_PB, ONS Up_ONS, LES Speed_SP 100, ADD Speed_SP + 10 into Speed_SP. Rung 1: XIC Slower_PB, ONS Down_ONS, GRT Speed_SP 20, SUB Speed_SP − 10 into Speed_SP.',
  done: "He spent twenty minutes pushing buttons and couldn't break it. Then he asked who wrote it. I told him. Don't let it go to your head.",
  tests: [
    ['wait', 200], ['expectN', { Speed_SP: 50 }, 'The speed should start at 50.'],
    ['tap', 'Faster_PB', 2], ['wait', 200], ['expectN', { Speed_SP: 70 }, 'Two pushes of FASTER: 70.'],
    ['press', 'Faster_PB'], ['wait', 1500], ['release', 'Faster_PB'], ['wait', 200], ['expectN', { Speed_SP: 80 }, 'Holding FASTER for a second and a half is still one push: 80.'],
    ['tap', 'Faster_PB', 4], ['wait', 200], ['expectN', { Speed_SP: 100 }, 'Four more pushes would be 120. It has to stop at 100.'],
    ['tap', 'Slower_PB'], ['wait', 200], ['expectN', { Speed_SP: 90 }, 'One push of SLOWER: 90.'],
    ['tap', 'Slower_PB', 9], ['wait', 200], ['expectN', { Speed_SP: 20 }, 'Nine more pushes of SLOWER would go to 0. It has to stop at 20.'],
    ['tap', 'Faster_PB'], ['wait', 200], ['expectN', { Speed_SP: 30 }, 'And FASTER still works from the bottom: 30.']
  ]
},
/* ------------------------------------------------------------ WEEK 7 */
{
  id: 'zpa', week: 7, kind: 'build',
  title: 'Zero Pressure',
  from: 'Dale, Maintenance Supervisor',
  story: "Welcome to the MDR line. Three zones of motorized rollers, each with its own motor card and its own photo eye. The rule on this line: boxes never push on each other. A zone runs if it's empty, or if the zone in front of it is moving. Zone 3 is the last one; it runs if it's empty or the takeaway conveyor says it's ready. Everything needs the RUN switch. Tap an eye to park a box on it, tap again to clear it.",
  goal: ['Each zone runs if its own eye is clear OR the zone downstream is running.', 'Zone 3 runs if its eye is clear OR the takeaway is ready.', 'When the takeaway gets ready, the whole line releases together.', 'RUN off: everything stops.'],
  learn: [
    { sym: 'Z1→Z2→Z3', name: 'Zero pressure accumulation', text: "Each zone only looks at itself and the one in front of it. Use the downstream zone's motor bit as a contact. That's how the release ripples back up the line." }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Takeaway_Rdy', label: 'TAKEAWAY', kind: 'sel', on: 'Ready', off: 'Busy' },
      { tag: 'Z1_Eye', label: 'ZONE 1 EYE', kind: 'eye', toggle: true },
      { tag: 'Z2_Eye', label: 'ZONE 2 EYE', kind: 'eye', toggle: true },
      { tag: 'Z3_Eye', label: 'ZONE 3 EYE', kind: 'eye', toggle: true }
    ],
    out: [
      { tag: 'Z1_Motor', label: 'ZONE 1', kind: 'motor' },
      { tag: 'Z2_Motor', label: 'ZONE 2', kind: 'motor' },
      { tag: 'Z3_Motor', label: 'ZONE 3', kind: 'motor' }
    ]
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'BRANCH'], par: 12,
  hint: 'Rung 0: XIC Run_Sel, then XIC Takeaway_Rdy with a branch under it holding XIO Z3_Eye, OTE Z3_Motor. Rung 1: XIC Run_Sel, XIO Z2_Eye with a branch XIC Z3_Motor, OTE Z2_Motor. Rung 2: same for zone 1, looking at Z2_Motor.',
  done: "Walked the line with the integrator's guy. He couldn't find two boxes touching. He asked if we'd hired someone from his company. Ha.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300], ['expect', { Z1_Motor: 1, Z2_Motor: 1, Z3_Motor: 1 }, 'RUN on, line empty: all three zones should run to pull boxes in.'],
    ['set', 'Z3_Eye', 1], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 1, Z1_Motor: 1 }, 'A box reached zone 3 and the takeaway is busy: zone 3 stops and holds it. Zones 1 and 2 are empty, so they keep running.'],
    ['set', 'Z2_Eye', 1], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 0, Z1_Motor: 1 }, 'A box in zone 2 with zone 3 stopped: zone 2 stops too. Zone 1 is empty and keeps running.'],
    ['set', 'Z1_Eye', 1], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 0, Z1_Motor: 0 }, 'All three zones full: everything stopped, nobody touching.'],
    ['set', 'Takeaway_Rdy', 1], ['wait', 300], ['expect', { Z3_Motor: 1, Z2_Motor: 1, Z1_Motor: 1 }, 'Takeaway ready: zone 3 runs, so zone 2 runs, so zone 1 runs. The whole train releases.'],
    ['set', 'Takeaway_Rdy', 0], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 0, Z1_Motor: 0 }, 'Takeaway busy again with boxes still on every eye: everything holds.'],
    ['set', 'Z3_Eye', 0], ['wait', 300], ['expect', { Z3_Motor: 1, Z2_Motor: 1, Z1_Motor: 1 }, 'The box left zone 3. Zone 3 is empty so it runs, and the zones behind it follow it up.'],
    ['set', 'Run_Sel', 0], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 0, Z1_Motor: 0 }, 'RUN off: everything stops.']
  ]
},
{
  id: 'sorter', week: 7, kind: 'build',
  title: 'Lane Assignment',
  from: 'Dale, Maintenance Supervisor',
  story: "The small sorter in returns. A scanner reads each box's barcode and the host system answers with a lane number. When the scanner says READ, grab that lane number and hang on to it. Lane 1 and lane 2 each have a divert with an eye right in front of it. When the box blocks a lane's eye, fire that divert only if the box is going to that lane, and only while it's on the eye. Anything else rides to the end. One box on the sorter at a time for now; tracking a whole train of boxes is a story for another day.",
  goal: ['On READ: save the scanner lane into Dest_Lane.', 'Box on lane 1 eye and Dest_Lane = 1: fire divert 1 (only while on the eye).', 'Same for lane 2.', 'Any other lane number: no divert fires.'],
  learn: [
    { sym: '[EQU]', name: 'Decisions from data', text: 'EQU Dest_Lane 1 is true only when the number is exactly 1. Put it in series with the lane eye and you only fire for boxes meant for that lane.' },
    { sym: '123→', name: 'Device numbers', text: 'The scanner number on the panel is an input, just like a button. It changes the moment a new box is scanned, so MOV it into your own tag when READ fires.' }
  ],
  io: {
    in: [
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'num', min: 0, max: 9, start: 0 },
      { tag: 'Scan_Read', label: 'READ', kind: 'pb', color: 'white' },
      { tag: 'Lane1_Eye', label: 'LANE 1 EYE', kind: 'eye' },
      { tag: 'Lane2_Eye', label: 'LANE 2 EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Divert1_Sol', label: 'DIVERT 1', kind: 'sol' },
      { tag: 'Divert2_Sol', label: 'DIVERT 2', kind: 'sol' }
    ],
    ints: [{ tag: 'Dest_Lane', label: 'DEST LANE', start: 0 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'GRT', 'LES', 'GEQ', 'LEQ', 'EQU', 'NEQ', 'MOV', 'ADD', 'SUB', 'BRANCH'], par: 8,
  hint: 'Rung 0: XIC Scan_Read, MOV Scan_Lane into Dest_Lane. Rung 1: XIC Lane1_Eye, EQU Dest_Lane 1, OTE Divert1_Sol. Rung 2: XIC Lane2_Eye, EQU Dest_Lane 2, OTE Divert2_Sol.',
  done: "Returns got through the whole afternoon without a single box in the wrong lane. The returns lead brought donuts. Save me one.",
  tests: [
    ['setN', 'Scan_Lane', 2], ['tap', 'Scan_Read'], ['setN', 'Scan_Lane', 0], ['wait', 200], ['expectN', { Dest_Lane: 2 }, 'The scanner read lane 2. Dest_Lane should hold 2, even after the scanner moves on.'],
    ['press', 'Lane1_Eye'], ['wait', 200], ['expect', { Divert1_Sol: 0, Divert2_Sol: 0 }, 'A lane 2 box passing lane 1 should NOT fire divert 1.'],
    ['release', 'Lane1_Eye'], ['press', 'Lane2_Eye'], ['wait', 200], ['expect', { Divert1_Sol: 0, Divert2_Sol: 1 }, 'At the lane 2 eye, divert 2 should fire.'],
    ['release', 'Lane2_Eye'], ['wait', 200], ['expect', { Divert2_Sol: 0 }, 'Once the box clears the eye, divert 2 should retract.'],
    ['setN', 'Scan_Lane', 1], ['tap', 'Scan_Read'], ['wait', 200], ['press', 'Lane1_Eye'], ['wait', 200], ['expect', { Divert1_Sol: 1, Divert2_Sol: 0 }, 'Next box is for lane 1: divert 1 should fire at the lane 1 eye.'],
    ['release', 'Lane1_Eye'], ['wait', 200], ['expect', { Divert1_Sol: 0 }, 'Divert 1 retracts after the box is gone.'],
    ['setN', 'Scan_Lane', 7], ['tap', 'Scan_Read'], ['wait', 200], ['press', 'Lane1_Eye'], ['wait', 200], ['release', 'Lane1_Eye'], ['press', 'Lane2_Eye'], ['wait', 200], ['expect', { Divert1_Sol: 0, Divert2_Sol: 0 }, 'A box for lane 7 should ride past both diverts to the end.'],
    ['release', 'Lane2_Eye']
  ]
},
{
  id: 'ghost-restart', week: 7, kind: 'debug',
  title: 'Ghost Restart',
  from: 'Dale, Maintenance Supervisor',
  story: "Storm last night. Power blinked for a second and the merge conveyor started back up by itself. A mechanic had his arm in it clearing a jam. He's fine. This time. The program uses latches for run and stop. Fix it so a power blip leaves the conveyor OFF until somebody pushes START. Use the Power blip button on the panel to see it happen.",
  goal: ['START runs the conveyor, STOP (N.C.) stops it.', 'After a power blip the conveyor stays OFF until someone presses START.'],
  learn: [
    { sym: '⚡', name: 'What happens on power-up', text: 'When a PLC powers up it does a pre-scan: every OTE goes OFF and timers reset. Latched (OTL) bits keep whatever they were. So a latched run bit restarts the machine on its own.' },
    { sym: '┤├ ║ ┤M├', name: 'Seal-in is the safe one', text: 'A seal-in circuit with OTE forgets everything on power loss. For anything that moves, that is exactly what you want.' }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pbnc', color: 'red' }
    ],
    out: [{ tag: 'Merge_Motor', label: 'MERGE', kind: 'motor' }],
    power: true
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'BRANCH'], par: 4,
  start: [
    { m: ['XIC Start_PB'], o: 'OTL Merge_Motor' },
    { m: ['XIO Stop_PB'], o: 'OTU Merge_Motor' }
  ],
  hint: 'Replace both rungs with one seal-in: XIC Start_PB with a branch XIC Merge_Motor, then XIC Stop_PB, then OTE Merge_Motor. Delete Rung 1.',
  done: "Killed the main breaker on purpose this morning, twice. Conveyor sat there like a good conveyor both times. Thank you.",
  tests: [
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 1 }, 'START should run the merge.'],
    ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Merge_Motor: 0 }, 'STOP should stop it.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 1 }, 'START runs it again.'],
    ['power'], ['wait', 500], ['expect', { Merge_Motor: 0 }, 'The power blinked. The merge must come back OFF and stay off.'],
    ['wait', 2000], ['expect', { Merge_Motor: 0 }, 'Two seconds later, still off. Nobody pushed START.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 1 }, 'START after the blip should run it.']
  ]
},
{
  id: 'estop-zone', week: 7, kind: 'build',
  title: 'Big Red Button',
  from: 'Dale, Maintenance Supervisor',
  story: "Every zone on this floor has a mushroom E-stop, wired normally closed. The safety relay does the real stopping, but the PLC has to play along. Rules: when an E-stop goes in, the conveyor stops and the zone is NOT ready. Pulling the E-stop back out does not restart anything. Somebody has to press RESET, and the blue READY light comes on, and THEN START will run it. RESET doesn't work while the E-stop is still in. Same rules after a power blip: not ready until RESET.",
  goal: ['RESET (with the E-stop out) makes the zone READY. READY light on.', 'E-stop in: conveyor off, READY off.', 'START only works when READY. STOP (N.C.) stops it.', 'After an E-stop or a power blip: RESET, then START. Nothing restarts on its own.'],
  learn: [
    { sym: '(●)', name: 'Mushroom E-stop', text: 'Push it in to stop, pull it out to release. Wired N.C. like every stop: the input is ON when it is pulled out and everything is OK.' },
    { sym: 'RESET→START', name: 'Two-step restart', text: 'Seal in a "ready" bit with RESET, broken by the E-stop. Then use that ready bit as a permissive in the run rung.' }
  ],
  io: {
    in: [
      { tag: 'EStop_OK', label: 'E-STOP', kind: 'estop' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' },
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pbnc', color: 'red' }
    ],
    out: [
      { tag: 'Ready_Light', label: 'READY', kind: 'lamp', color: 'blue' },
      { tag: 'Conveyor_Motor', label: 'ZONE 4', kind: 'motor' }
    ],
    power: true
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'BRANCH'], par: 9,
  hint: 'Rung 0: XIC Reset_PB with a branch XIC Ready_Light, then XIC EStop_OK, OTE Ready_Light. Rung 1: XIC Start_PB with a branch XIC Conveyor_Motor, then XIC Stop_PB, XIC Ready_Light, OTE Conveyor_Motor.',
  done: "Safety walked the zone and hit every E-stop. Passed first try. They looked confused. Usually takes us three.",
  tests: [
    ['wait', 300], ['expect', { Ready_Light: 0, Conveyor_Motor: 0 }, 'Power up: the zone is not ready and nothing runs.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'START does nothing until the zone is reset.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Ready_Light: 1, Conveyor_Motor: 0 }, 'RESET makes the zone READY. It does not start the conveyor.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 1 }, 'Ready plus START: the conveyor runs.'],
    ['set', 'EStop_OK', 1], ['wait', 300], ['expect', { Conveyor_Motor: 0, Ready_Light: 0 }, 'E-stop pushed in: conveyor stops, READY goes off.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Ready_Light: 0 }, 'RESET must not work while the E-stop is still in.'],
    ['set', 'EStop_OK', 0], ['wait', 500], ['expect', { Conveyor_Motor: 0, Ready_Light: 0 }, 'Pulling the E-stop out restarts nothing. Still not ready.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'START without a RESET first still does nothing.'],
    ['tap', 'Reset_PB'], ['tap', 'Start_PB'], ['wait', 300], ['expect', { Ready_Light: 1, Conveyor_Motor: 1 }, 'RESET, then START: running again.'],
    ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0, Ready_Light: 1 }, 'STOP stops the conveyor. The zone is still READY.'],
    ['tap', 'Start_PB'], ['wait', 300], ['power'], ['wait', 500], ['expect', { Conveyor_Motor: 0, Ready_Light: 0 }, 'Power blip: conveyor off and the zone not ready.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Conveyor_Motor: 0 }, 'After the blip START alone does nothing.']
  ]
},
{
  id: 'whole-zone', week: 7, kind: 'build',
  title: 'The Whole Zone',
  from: 'Dale, Maintenance Supervisor',
  story: "Big one. The new MDR zone in outbound gets the works. Three zones of zero-pressure accumulation like before, but instead of a RUN switch the zone runs off a READY that you get from RESET, and loses on E-stop or a power blip. And the supervisor wants a LINE FULL beacon: if zone 1 has a box sitting on it, stopped, for 3 seconds straight, the line has backed all the way up. Beacon on until zone 1 moves again.",
  goal: ['RESET with the E-stop out: READY. E-stop or power blip: not ready, everything stops.', 'Zero pressure on 3 zones, all needing READY.', 'Zone 1 blocked AND stopped for 3 s: LINE FULL beacon on.', 'Beacon off as soon as zone 1 moves.'],
  learn: [
    { sym: '★', name: 'Week 7 boss', text: "Plan it as blocks: a ready rung, three zone rungs, a timer, a beacon. Each one's small. Getting them all to agree is the job." }
  ],
  io: {
    in: [
      { tag: 'EStop_OK', label: 'E-STOP', kind: 'estop' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' },
      { tag: 'Takeaway_Rdy', label: 'TAKEAWAY', kind: 'sel', on: 'Ready', off: 'Busy' },
      { tag: 'Z1_Eye', label: 'ZONE 1 EYE', kind: 'eye', toggle: true },
      { tag: 'Z2_Eye', label: 'ZONE 2 EYE', kind: 'eye', toggle: true },
      { tag: 'Z3_Eye', label: 'ZONE 3 EYE', kind: 'eye', toggle: true }
    ],
    out: [
      { tag: 'Ready_Light', label: 'READY', kind: 'lamp', color: 'blue' },
      { tag: 'Full_Beacon', label: 'LINE FULL', kind: 'lamp', color: 'amber' },
      { tag: 'Z1_Motor', label: 'ZONE 1', kind: 'motor' },
      { tag: 'Z2_Motor', label: 'ZONE 2', kind: 'motor' },
      { tag: 'Z3_Motor', label: 'ZONE 3', kind: 'motor' }
    ],
    timers: ['Full_TMR'],
    power: true
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'CTU', 'RES', 'ONS', 'GRT', 'LES', 'EQU', 'MOV', 'BRANCH'], par: 21,
  hint: 'Rung 0: XIC Reset_PB with a branch XIC Ready_Light, then XIC EStop_OK, OTE Ready_Light. Rungs 1-3: the zero pressure rungs from WO-122 with XIC Ready_Light instead of Run_Sel. Rung 4: XIC Z1_Eye, XIO Z1_Motor, TON Full_TMR 3s. Rung 5: XIC Full_TMR.DN, OTE Full_Beacon.',
  done: "Outbound ran a full shift on your zone. Two E-stops, one breaker trip, zero boxes touching, and the beacon caught a backup on the dock before anyone else did. You're not new anymore.",
  tests: [
    ['wait', 300], ['expect', { Ready_Light: 0, Z1_Motor: 0, Z2_Motor: 0, Z3_Motor: 0 }, 'Power up: not ready, all zones stopped.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Ready_Light: 1, Z1_Motor: 1, Z2_Motor: 1, Z3_Motor: 1 }, 'RESET: ready, and the empty zones all run.'],
    ['set', 'Z3_Eye', 1], ['set', 'Z2_Eye', 1], ['wait', 300], ['expect', { Z3_Motor: 0, Z2_Motor: 0, Z1_Motor: 1 }, 'Boxes in zones 2 and 3, takeaway busy: those two hold, zone 1 runs.'],
    ['set', 'Z1_Eye', 1], ['wait', 1500], ['expect', { Z1_Motor: 0, Full_Beacon: 0 }, 'Zone 1 full and stopped for 1.5 seconds: not long enough for LINE FULL yet.'],
    ['wait', 2000], ['expect', { Full_Beacon: 1 }, 'Zone 1 has been blocked and stopped for 3.5 seconds: LINE FULL on.'],
    ['set', 'Takeaway_Rdy', 1], ['wait', 300], ['expect', { Z1_Motor: 1, Z2_Motor: 1, Z3_Motor: 1, Full_Beacon: 0 }, 'Takeaway ready: everything releases and LINE FULL goes off right away.'],
    ['set', 'EStop_OK', 1], ['wait', 300], ['expect', { Ready_Light: 0, Z1_Motor: 0, Z2_Motor: 0, Z3_Motor: 0 }, 'E-stop in: not ready, every zone stops.'],
    ['set', 'EStop_OK', 0], ['wait', 500], ['expect', { Ready_Light: 0, Z1_Motor: 0, Z2_Motor: 0, Z3_Motor: 0 }, 'E-stop out: still nothing until RESET.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Ready_Light: 1, Z3_Motor: 1 }, 'RESET: back to running.'],
    ['power'], ['wait', 500], ['expect', { Ready_Light: 0, Z1_Motor: 0, Z2_Motor: 0, Z3_Motor: 0 }, 'Power blip: not ready, nothing moves.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Ready_Light: 1, Z1_Motor: 1, Z2_Motor: 1, Z3_Motor: 1 }, 'RESET after the blip: running again.']
  ]
},
/* ------------------------------------------------------------ WEEK 8 */
{
  id: 'scan-order', week: 8, kind: 'debug',
  title: 'One Scan Too Late',
  from: 'Dale, Maintenance Supervisor',
  story: "Pick-to-light totals on aisle 9. A contractor wrote it in three tidy steps: count the request, make the request, clear the request. Every rung looks right. I've read it five times. The total never moves. Not once. Go figure out why, then explain it to me slowly.",
  goal: ['Each box past the eye adds exactly 1 to PICKS.', 'Count_Req still gets cleared after each count.'],
  learn: [
    { sym: '0→1→2', name: 'Scan order matters', text: 'The PLC solves rung 0, then 1, then 2, then starts over. A bit that is turned on and back off below the rung that reads it is gone before that rung ever sees it.' },
    { sym: '↑', name: 'Moving rungs', text: 'The ↑ button on a rung moves it up one spot. Sometimes the fix is not a single new instruction.' }
  ],
  io: {
    in: [{ tag: 'Pick_Eye', label: 'PICK EYE', kind: 'eye' }],
    out: [],
    bits: ['Count_Req', 'Eye_ONS'],
    ints: [{ tag: 'Pick_Total', label: 'PICKS', start: 0 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'ONS', 'ADD', 'MOV', 'BRANCH'], par: 7,
  start: [
    { m: ['XIC Count_Req'], o: 'ADD Pick_Total 1 Pick_Total' },
    { m: ['XIC Pick_Eye', 'ONS Eye_ONS'], o: 'OTL Count_Req' },
    { m: ['XIC Count_Req'], o: 'OTU Count_Req' }
  ],
  hint: 'Rung 1 latches Count_Req and rung 2 unlatches it in the same scan, so rung 0 never sees it ON. Move rung 0 down below rung 1 (tap ↑ on rung 1).',
  done: "Total's counting. I made the contractor read your fix. He said 'huh'. That's two people who've said 'huh' about your work.",
  tests: [
    ['wait', 200], ['expectN', { Pick_Total: 0 }, 'No picks yet: 0.'],
    ['tap', 'Pick_Eye', 3], ['wait', 200], ['expectN', { Pick_Total: 3 }, 'Three boxes past the eye: PICKS should be 3.'],
    ['expect', { Count_Req: 0 }, 'Count_Req should be cleared after each count, not left on.'],
    ['press', 'Pick_Eye'], ['wait', 1000], ['release', 'Pick_Eye'], ['wait', 200], ['expectN', { Pick_Total: 4 }, 'A box held on the eye counts once: 4.']
  ]
},
{
  id: 'flicker', week: 8, kind: 'debug',
  title: 'Glint',
  from: 'Dale, Maintenance Supervisor',
  story: "New shrink-wrap supplier. Shiny stuff. The case-count eye on the stretch line catches glints off the wrap and flickers, and every flicker counts as a case. We're 'shipping' about four times what we actually ship. A real case blocks the eye solid for at least half a second. A glint is a few hundredths of a second. Only count it if the eye has been blocked solid for 0.2 seconds. Use the GLINT button on the panel to see it happen.",
  goal: ['A real case (eye blocked solid 0.2 s or more) counts once.', 'Glints and flicker never count.', 'A case with some flicker at the front and back still counts exactly once.'],
  learn: [
    { sym: '[TON] 0.2s', name: 'Debounce', text: 'Run the input through a short TON and use the timer .DN instead of the raw input. The flicker never lasts long enough for the timer to finish.' }
  ],
  io: {
    in: [{ tag: 'Case_Eye', label: 'CASE EYE', kind: 'eye', flicker: true }],
    out: [],
    bits: ['Eye_ONS'],
    timers: ['Eye_DB'],
    ints: [{ tag: 'Case_Total', label: 'CASES', start: 0 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'ONS', 'ADD', 'MOV', 'BRANCH'], par: 5,
  start: [{ m: ['XIC Case_Eye', 'ONS Eye_ONS'], o: 'ADD Case_Total 1 Case_Total' }],
  hint: 'New rung 0: XIC Case_Eye, TON Eye_DB 0.2s. Then in the counting rung, change XIC Case_Eye to XIC Eye_DB.DN.',
  done: "Count matches the trucks again. Purchasing wants to know if we can 'debounce' the new wrap supplier. I said that's above my pay grade.",
  tests: [
    ['press', 'Case_Eye'], ['wait', 600], ['release', 'Case_Eye'], ['wait', 300],
    ['press', 'Case_Eye'], ['wait', 600], ['release', 'Case_Eye'], ['wait', 300],
    ['press', 'Case_Eye'], ['wait', 600], ['release', 'Case_Eye'], ['wait', 300],
    ['expectN', { Case_Total: 3 }, 'Three real cases went by: CASES should be 3.'],
    ['chatter', 'Case_Eye', 1500, 40, 0], ['wait', 300], ['expectN', { Case_Total: 3 }, 'A second and a half of glints and flicker. Nothing real went by: still 3.'],
    ['chatter', 'Case_Eye', 240, 30, 1], ['wait', 600], ['chatter', 'Case_Eye', 300, 30, 0], ['wait', 300], ['expectN', { Case_Total: 4 }, 'A real case with flicker on the front and back edges counts exactly once: 4.']
  ]
},
{
  id: 'heartbeat', week: 8, kind: 'build',
  title: 'Are You Still There?',
  from: 'Dale, Maintenance Supervisor',
  story: "The sorter gets its orders from the WMS over the network. If that link dies, the sorter keeps running blind and dumps everything down the reject lane. IT gave us a heartbeat bit: the WMS flips it on and off every second. If it stops flipping for 3 seconds (stuck ON or stuck OFF, either one), latch a COMM FAULT, stop the induct, and make somebody press RESET once the link is back. Use UNPLUG on the panel to kill the link.",
  goal: ['Heartbeat flipping: induct runs when RUN is on.', 'Heartbeat stuck ON or stuck OFF for 3 s: COMM FAULT latches, induct stops.', 'Fault stays on until RESET, and RESET only clears it if the heartbeat is back.'],
  learn: [
    { sym: '⏱⏱', name: 'Watching for change', text: "One timer times while the heartbeat is ON, another while it's OFF. A healthy heartbeat resets each one every second. If either one ever finishes, the heartbeat is stuck." },
    { sym: '♥', name: 'Heartbeats', text: 'Every link between systems in a warehouse (WMS, sorter, scanners, robots) should have one. A frozen bit looks exactly like a healthy one unless you watch it change.' }
  ],
  io: {
    in: [
      { tag: 'WMS_Beat', label: 'WMS LINK', kind: 'beat', period: 1000 },
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [
      { tag: 'Induct_Motor', label: 'INDUCT', kind: 'motor' },
      { tag: 'Comm_Fault', label: 'COMM FAULT', kind: 'lamp', color: 'red' }
    ],
    timers: ['Beat_On_TMR', 'Beat_Off_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'ONS', 'BRANCH'], par: 12,
  hint: 'Rung 0: XIC WMS_Beat, TON Beat_On_TMR 3s. Rung 1: XIO WMS_Beat, TON Beat_Off_TMR 3s. Rung 2: XIC Beat_On_TMR.DN with a branch XIC Beat_Off_TMR.DN, OTL Comm_Fault. Rung 3: XIC Reset_PB, OTU Comm_Fault. Rung 4: XIC Run_Sel, XIO Comm_Fault, OTE Induct_Motor.',
  done: "IT rebooted a switch at 2 AM without telling anybody. Sorter faulted out clean, zero mis-sorts. IT says they'll call next time. They won't. Doesn't matter now.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300], ['expect', { Induct_Motor: 1, Comm_Fault: 0 }, 'RUN on with a healthy heartbeat: the induct runs.'],
    ['wait', 6000], ['expect', { Induct_Motor: 1, Comm_Fault: 0 }, 'Six seconds of a healthy heartbeat flipping every second: still running, no fault.'],
    ['cut', 'WMS_Beat'], ['wait', 1500], ['expect', { Comm_Fault: 0 }, 'The link just died. Under 2 seconds without a change is not a fault yet.'],
    ['wait', 2000], ['expect', { Comm_Fault: 1, Induct_Motor: 0 }, 'Over 3 seconds with no change: COMM FAULT on, induct stopped.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Comm_Fault: 1, Induct_Motor: 0 }, 'RESET while the link is still dead: the fault comes right back.'],
    ['uncut', 'WMS_Beat'], ['wait', 2000], ['expect', { Comm_Fault: 1, Induct_Motor: 0 }, 'Link is back, but nobody pressed RESET: still faulted.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Comm_Fault: 0, Induct_Motor: 1 }, 'RESET with the link healthy: fault clears and the induct runs.'],
    ['wait', 1300], ['cut', 'WMS_Beat'], ['wait', 4200], ['expect', { Comm_Fault: 1, Induct_Motor: 0 }, 'Link dies again, stuck the other way this time: COMM FAULT again.']
  ]
},
{
  id: 'no-ticket', week: 8, kind: 'debug',
  title: 'No Ticket',
  from: 'Dale, Maintenance Supervisor',
  story: "Stretch wrapper in shipping. The OEM is out of business, there's no manual, no drawings, and nobody knows who wrote this program. All I've got is what the operator told me. Read the ladder, figure out what it does, find what's wrong. I'll be in my office.",
  goal: ['Operator: "Pallet goes on, I hit START, table spins and the carriage goes up then down."', '"When it\'s done the DONE light comes on and I pull the pallet."', '"Next pallet, START again." (But the DONE light never comes on, so nobody knows when it\'s finished.)', 'START on a pallet that is already wrapped should do nothing.'],
  learn: [
    { sym: '?', name: 'Reading someone else\'s code', text: 'Go rung by rung and say out loud what each one does. Then flip to RUN and watch it. The bug is usually where what it does and what you said stop matching.' }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Pallet_Eye', label: 'PALLET EYE', kind: 'eye', toggle: true }
    ],
    out: [
      { tag: 'Turntable', label: 'TURNTABLE', kind: 'motor' },
      { tag: 'Carriage_Up', label: 'CARRIAGE UP', kind: 'lamp', color: 'green' },
      { tag: 'Carriage_Down', label: 'CARRIAGE DN', kind: 'lamp', color: 'amber' },
      { tag: 'Done_Light', label: 'DONE', kind: 'lamp', color: 'green' }
    ],
    bits: ['Wrapping'],
    timers: ['Wrap_TMR', 'Half_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'CTU', 'RES', 'ONS', 'BRANCH'], par: 22,
  start: [
    { m: ['XIC Start_PB', 'XIC Pallet_Eye', 'XIO Done_Light', 'XIO Wrap_TMR.DN'], b: [['XIC Wrapping']], o: 'OTE Wrapping' },
    { m: ['XIC Wrapping'], o: 'TON Wrap_TMR 6' },
    { m: ['XIC Wrapping'], o: 'OTE Turntable' },
    { m: ['XIC Wrapping'], o: 'TON Half_TMR 3' },
    { m: ['XIC Wrapping', 'XIO Half_TMR.DN'], o: 'OTE Carriage_Up' },
    { m: ['XIC Wrapping', 'XIC Half_TMR.DN'], o: 'OTE Carriage_Down' },
    { m: ['XIC Wrap_TMR.DN'], o: 'OTL Done_Light' },
    { m: ['XIC Pallet_Eye'], o: 'OTU Done_Light' }
  ],
  hint: 'Rung 6 latches DONE and rung 7 unlatches it in the very same scan because the pallet is still sitting there. DONE should clear when the pallet is REMOVED: change rung 7 to XIO Pallet_Eye.',
  done: "Operators can see when it's done now. Turns out they've been pulling pallets halfway through the wrap for a year. Explains a few things about our damage claims.",
  tests: [
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Turntable: 0 }, 'START with no pallet on the table does nothing.'],
    ['set', 'Pallet_Eye', 1], ['tap', 'Start_PB'], ['wait', 500], ['expect', { Turntable: 1, Carriage_Up: 1, Carriage_Down: 0 }, 'Pallet on, START: table spins, carriage goes up.'],
    ['wait', 3000], ['expect', { Turntable: 1, Carriage_Up: 0, Carriage_Down: 1 }, 'Halfway through: carriage comes back down.'],
    ['wait', 3000], ['expect', { Turntable: 0, Done_Light: 1 }, 'After 6 seconds: table stops and DONE comes on.'],
    ['wait', 1000], ['expect', { Done_Light: 1 }, 'DONE stays on while the wrapped pallet sits there.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Turntable: 0 }, 'START on a pallet that is already wrapped does nothing.'],
    ['set', 'Pallet_Eye', 0], ['wait', 300], ['expect', { Done_Light: 0 }, 'Operator pulls the pallet: DONE goes off.'],
    ['set', 'Pallet_Eye', 1], ['tap', 'Start_PB'], ['wait', 500], ['expect', { Turntable: 1, Carriage_Up: 1 }, 'Next pallet, START: wrapping again.']
  ]
},
{
  id: 'night-shift', week: 8, kind: 'debug',
  title: "Night Shift's Masterpiece",
  from: 'Dale, Maintenance Supervisor',
  story: "The merge conveyor with jam detect. Night shift 'improved' it. I count at least three things wrong and I'm not telling you which. The operators need: START and STOP (N.C.) like normal. Eye blocked 2 seconds straight is a jam, the conveyor stops, JAM light latches. RESET clears the jam but does not start the conveyor. No starting while jammed. Commission it and read every failed check carefully. Each one points at a different bug.",
  goal: ['START starts, STOP (N.C.) stops, every time.', 'Eye blocked 2 s: JAM latches, conveyor stops.', 'Can\'t start while jammed. RESET clears the jam, then START runs again.'],
  learn: [
    { sym: '★', name: 'Week 8 boss', text: 'Fix one bug at a time and commission after each one. The checklist failing at a later step means you got the earlier one.' }
  ],
  io: {
    in: [
      { tag: 'Start_PB', label: 'START', kind: 'pb', color: 'green' },
      { tag: 'Stop_PB', label: 'STOP', kind: 'pbnc', color: 'red' },
      { tag: 'Jam_Eye', label: 'JAM EYE', kind: 'eye' },
      { tag: 'Reset_PB', label: 'RESET', kind: 'pb', color: 'blue' }
    ],
    out: [
      { tag: 'Merge_Motor', label: 'MERGE', kind: 'motor' },
      { tag: 'Jam_Light', label: 'JAM', kind: 'lamp', color: 'red' }
    ],
    timers: ['Jam_TMR']
  },
  tools: ['XIC', 'XIO', 'OTE', 'OTL', 'OTU', 'TON', 'ONS', 'BRANCH'], par: 11,
  start: [
    { m: ['XIC Start_PB', 'XIO Stop_PB', 'XIO Jam_Light'], b: [['XIC Merge_Motor', 'WIRE']], o: 'OTE Merge_Motor' },
    { m: ['XIC Jam_Eye'], o: 'TON Jam_TMR 20' },
    { m: ['XIC Jam_TMR.DN'], o: 'OTL Jam_Light' },
    { m: ['XIC Reset_PB'], o: 'OTU Jam_Light' }
  ],
  hint: 'Bug 1: STOP is N.C., so it needs XIC, not XIO. Bug 2: the seal-in branch reaches past STOP (clear the WIRE in branch box 2) so STOP can never break it. Bug 3: the jam timer preset is 20 seconds, not 2.',
  done: "Three bugs, all fixed, and you didn't even need the hint. ...You didn't, right? Either way. Night shift is no longer allowed to 'improve' things. That's policy now. You wrote the policy. Congratulations.",
  tests: [
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 1 }, 'START should run the merge.'],
    ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Merge_Motor: 0 }, 'STOP should stop it.'],
    ['tap', 'Start_PB'], ['wait', 300], ['tap', 'Jam_Eye', 3], ['wait', 300], ['expect', { Merge_Motor: 1, Jam_Light: 0 }, 'Boxes passing normally: still running, no jam.'],
    ['press', 'Jam_Eye'], ['wait', 2500], ['expect', { Merge_Motor: 0, Jam_Light: 1 }, 'Eye blocked for 2.5 seconds: JAM on, merge stopped.'],
    ['release', 'Jam_Eye'], ['wait', 500], ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 0, Jam_Light: 1 }, 'No starting while jammed.'],
    ['tap', 'Reset_PB'], ['wait', 300], ['expect', { Merge_Motor: 0, Jam_Light: 0 }, 'RESET clears JAM but does not start the merge.'],
    ['tap', 'Start_PB'], ['wait', 300], ['expect', { Merge_Motor: 1 }, 'START after the reset: running.'],
    ['tap', 'Stop_PB'], ['wait', 300], ['expect', { Merge_Motor: 0 }, 'And STOP still stops it.']
  ]
},
/* ------------------------------------------------------------ WEEK 9 */
{
  id: 'get-in-line', week: 9, kind: 'build',
  title: 'Get In Line',
  from: 'Dale, Maintenance Supervisor',
  story: "Before I let you near the sorter, you need to understand queues. The returns desk scans a box, the system gives it a lane number, and the box goes on a short belt to the next person. They get them in the same order they were scanned. Make a queue: LOAD puts the scanner's lane number in line. NEXT takes the oldest one out and shows it on NOW SERVING. Empty line, NEXT shows 0. Light FULL when the line has 5 waiting.",
  goal: ['LOAD adds the scanner lane to the back of the line.', 'NEXT takes the oldest one out and puts it on NOW SERVING.', 'NEXT on an empty line shows 0.', 'FULL light when 5 are waiting.'],
  learn: [
    { sym: '[FFL]', name: 'FFL · FIFO Load', text: 'First In, First Out. On each false-to-true of its rung, adds the Source to the back of the FIFO. No ONS needed, it only acts on the edge.' },
    { sym: '[FFU]', name: 'FFU · FIFO Unload', text: 'On each false-to-true, takes the OLDEST value out of the front of the FIFO and puts it in the Destination. Everything else moves up one.' },
    { sym: '.EM .DN .POS', name: 'FIFO bits', text: '.EM = empty, .DN = full, .POS = how many are in it right now.' }
  ],
  io: {
    in: [
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'num', min: 0, max: 9, start: 0 },
      { tag: 'Load_PB', label: 'LOAD', kind: 'pb', color: 'green' },
      { tag: 'Next_PB', label: 'NEXT', kind: 'pb', color: 'blue' }
    ],
    out: [{ tag: 'Full_Light', label: 'FULL', kind: 'lamp', color: 'amber' }],
    ints: [{ tag: 'Now_Serving', label: 'NOW SERVING', start: 0 }],
    fifos: [{ tag: 'Line_FIFO', len: 5 }]
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'EQU', 'NEQ', 'GRT', 'LES', 'MOV', 'FFL', 'FFU', 'RES', 'BRANCH'], par: 6,
  hint: 'Rung 0: XIC Load_PB, FFL Scan_Lane into Line_FIFO. Rung 1: XIC Next_PB, FFU Line_FIFO into Now_Serving. Rung 2: XIC Line_FIFO.DN, OTE Full_Light.',
  done: "Returns desk says it's the first time the boxes and the screen have been in the same order. That's a FIFO. You're going to use about a hundred of them on the sorter.",
  tests: [
    ['setN', 'Scan_Lane', 3], ['tap', 'Load_PB'], ['setN', 'Scan_Lane', 1], ['tap', 'Load_PB'], ['setN', 'Scan_Lane', 2], ['tap', 'Load_PB'], ['wait', 200],
    ['expectN', { Now_Serving: 0 }, 'Three loaded, nobody has pressed NEXT yet: NOW SERVING still 0.'],
    ['tap', 'Next_PB'], ['wait', 200], ['expectN', { Now_Serving: 3 }, 'First NEXT: the first one loaded was lane 3.'],
    ['press', 'Next_PB'], ['wait', 1000], ['release', 'Next_PB'], ['wait', 200], ['expectN', { Now_Serving: 1 }, 'Holding NEXT is still just one: lane 1.'],
    ['tap', 'Next_PB'], ['wait', 200], ['expectN', { Now_Serving: 2 }, 'Then lane 2.'],
    ['tap', 'Next_PB'], ['wait', 200], ['expectN', { Now_Serving: 0 }, 'Line is empty: NOW SERVING shows 0.'],
    ['setN', 'Scan_Lane', 4], ['tap', 'Load_PB', 4], ['wait', 200], ['expect', { Full_Light: 0 }, 'Four waiting: not full yet.'],
    ['tap', 'Load_PB'], ['wait', 200], ['expect', { Full_Light: 1 }, 'Five waiting: FULL on.'],
    ['tap', 'Next_PB'], ['wait', 200], ['expect', { Full_Light: 0 }, 'One served, four left: FULL off.']
  ]
},
{
  id: 'track-divert', week: 9, kind: 'build',
  title: 'Track and Divert',
  from: 'Dale, Maintenance Supervisor',
  story: "The returns sorter, for real this time. Boxes ride the belt past the scanner, then lane 1's divert, then off the end. Last time I let you get away with one box at a time. Now there are two or three boxes between the scanner and the divert at any moment, so the lane the scanner just read is NOT the lane of the box sitting at the divert. Queue the lanes up as boxes get scanned and pull them off as boxes reach lane 1. Hit SEND or AUTO on the panel to feed boxes in.",
  goal: ['RUN on: sorter belt runs.', 'Every box for lane 1 diverts into lane 1.', 'Everything else rides to the end.', 'Boxes keep their order on the belt, so the queue stays lined up with them.'],
  learn: [
    { sym: '▢▢▢→', name: 'Tracking', text: "Scanner eye goes ON: load the scanner's lane into a FIFO. Lane 1 eye goes ON: unload the front of the FIFO. That's the lane of the box that's actually sitting there." },
    { sym: '⇘', name: 'The divert', text: 'A box only goes down the lane if the divert is ON while that box is on the lane eye. Fire it for the wrong box and the wrong box goes in.' }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Scan_Eye', label: 'SCANNER EYE', kind: 'eye' },
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'scan' },
      { tag: 'L1_Eye', label: 'LANE 1 EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Sorter_Motor', label: 'SORTER', kind: 'motor' },
      { tag: 'Divert1_Sol', label: 'DIVERT 1', kind: 'sol' }
    ],
    ints: [{ tag: 'L1_Box', label: 'AT LANE 1', start: 0 }],
    fifos: [{ tag: 'Trk_FIFO', len: 8 }],
    sorter: { motor: 'Sorter_Motor', speed: 25, len: 6, gap: 10,
      scanner: { at: 8, eye: 'Scan_Eye', lane: 'Scan_Lane' },
      lanes: [{ n: 1, at: 52, eye: 'L1_Eye', divert: 'Divert1_Sol' }] }
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'EQU', 'NEQ', 'GRT', 'LES', 'MOV', 'FFL', 'FFU', 'RES', 'TON', 'BRANCH'], par: 9,
  hint: 'Rung 0: XIC Run_Sel, OTE Sorter_Motor. Rung 1: XIC Scan_Eye, FFL Scan_Lane into Trk_FIFO. Rung 2: XIC L1_Eye, FFU Trk_FIFO into L1_Box. Rung 3: XIC L1_Eye, EQU L1_Box 1, OTE Divert1_Sol.',
  done: "Ran two hundred returns through it this afternoon. Zero in the wrong place. You're tracking boxes now. That's the job.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300], ['expect', { Sorter_Motor: 1 }, 'RUN on: the sorter belt runs.'],
    ['feed', [1, 2, 1, 1, 3, 1, 2, 2, 1]], ['sortrun', 40000, 'Nine boxes, mixed lanes. Every lane 1 box goes down lane 1, everything else rides to the end.'],
    ['feed', [2, 2, 2, 1, 1]], ['sortrun', 40000, 'Another batch: three for the end, then two for lane 1.'],
    ['set', 'Run_Sel', 0], ['wait', 300], ['expect', { Sorter_Motor: 0 }, 'RUN off: belt stops.']
  ]
},
{
  id: 'pass-it-on', week: 9, kind: 'build',
  title: 'Pass It On',
  from: 'Dale, Maintenance Supervisor',
  story: "They added lane 2. Same idea, but now lane 2 needs to know which boxes made it past lane 1. A box that doesn't divert at lane 1 keeps going, so its lane number needs to keep going too. One FIFO from the scanner to lane 1, a second FIFO from lane 1 to lane 2.",
  goal: ['Lane 1 boxes divert at lane 1, lane 2 boxes at lane 2.', 'Everything else to the end.', 'A box that passes lane 1 gets passed on to the lane 2 queue.'],
  learn: [
    { sym: '[FFU]→[FFL]', name: 'Chained FIFOs', text: 'At each divert: unload the front of this section\'s FIFO. If it is not for this lane, load that same number into the next section\'s FIFO. The boxes and the numbers move down the line together.' }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Scan_Eye', label: 'SCANNER EYE', kind: 'eye' },
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'scan' },
      { tag: 'L1_Eye', label: 'LANE 1 EYE', kind: 'eye' },
      { tag: 'L2_Eye', label: 'LANE 2 EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Sorter_Motor', label: 'SORTER', kind: 'motor' },
      { tag: 'Divert1_Sol', label: 'DIVERT 1', kind: 'sol' },
      { tag: 'Divert2_Sol', label: 'DIVERT 2', kind: 'sol' }
    ],
    ints: [{ tag: 'L1_Box', label: 'AT LANE 1', start: 0 }, { tag: 'L2_Box', label: 'AT LANE 2', start: 0 }],
    fifos: [{ tag: 'Trk1_FIFO', len: 8 }, { tag: 'Trk2_FIFO', len: 8 }],
    sorter: { motor: 'Sorter_Motor', speed: 25, len: 6, gap: 10,
      scanner: { at: 8, eye: 'Scan_Eye', lane: 'Scan_Lane' },
      lanes: [{ n: 1, at: 42, eye: 'L1_Eye', divert: 'Divert1_Sol' }, { n: 2, at: 72, eye: 'L2_Eye', divert: 'Divert2_Sol' }] }
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'EQU', 'NEQ', 'GRT', 'LES', 'MOV', 'FFL', 'FFU', 'RES', 'TON', 'BRANCH'], par: 17,
  hint: 'Rungs 0-3 like WO-133 but with Trk1_FIFO. Rung 4: XIC L1_Eye, NEQ L1_Box 1, FFL L1_Box into Trk2_FIFO. Rung 5: XIC L2_Eye, FFU Trk2_FIFO into L2_Box. Rung 6: XIC L2_Eye, EQU L2_Box 2, OTE Divert2_Sol.',
  done: "Two lanes, no mistakes. The integrator wanted forty grand to add lane 2. I'm not going to tell him.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300],
    ['feed', [2, 1, 3, 2, 2, 1, 1, 3, 2, 1]], ['sortrun', 50000, 'Ten boxes for lanes 1, 2 and the end: every one lands where it should.'],
    ['feed', [3, 3, 2, 3, 1, 2]], ['sortrun', 50000, 'Next batch: still every box in the right place.']
  ]
},
{
  id: 'phantom-box', week: 9, kind: 'debug',
  title: 'Phantom Box',
  from: 'Dale, Maintenance Supervisor',
  story: "Your two-lane sorter worked great for a week. Then the shiny totes showed up from the new vendor. Every time one goes past a lane eye, that box goes to the wrong place, AND every box after it is wrong too, until someone clears the queues. Turn on SHINY on the panel and watch the lane eyes when one goes by.",
  goal: ['Every box lands in the right place, shiny totes included.', 'A glint on a lane eye must not unload the queue twice.'],
  learn: [
    { sym: '⇉', name: 'Why everything after it is wrong', text: 'If the eye chatters, the FFU fires two or three times for one box. Now the queue is ahead of the belt, and every box after it gets somebody else\'s lane.' },
    { sym: '[TON]', name: 'Same cure as the Glint', text: 'Debounce the lane eyes with a short TON and run the FFU, the divert and the pass-along off the timer .DN instead of the raw eye.' }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'Scan_Eye', label: 'SCANNER EYE', kind: 'eye' },
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'scan' },
      { tag: 'L1_Eye', label: 'LANE 1 EYE', kind: 'eye' },
      { tag: 'L2_Eye', label: 'LANE 2 EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Sorter_Motor', label: 'SORTER', kind: 'motor' },
      { tag: 'Divert1_Sol', label: 'DIVERT 1', kind: 'sol' },
      { tag: 'Divert2_Sol', label: 'DIVERT 2', kind: 'sol' }
    ],
    ints: [{ tag: 'L1_Box', label: 'AT LANE 1', start: 0 }, { tag: 'L2_Box', label: 'AT LANE 2', start: 0 }],
    fifos: [{ tag: 'Trk1_FIFO', len: 8 }, { tag: 'Trk2_FIFO', len: 8 }],
    timers: ['L1_DB', 'L2_DB'],
    sorter: { motor: 'Sorter_Motor', speed: 25, len: 6, gap: 10, shiny: true,
      scanner: { at: 8, eye: 'Scan_Eye', lane: 'Scan_Lane' },
      lanes: [{ n: 1, at: 42, eye: 'L1_Eye', divert: 'Divert1_Sol' }, { n: 2, at: 72, eye: 'L2_Eye', divert: 'Divert2_Sol' }] }
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'EQU', 'NEQ', 'GRT', 'LES', 'MOV', 'FFL', 'FFU', 'RES', 'TON', 'BRANCH'], par: 21,
  start: [
    { m: ['XIC Run_Sel'], o: 'OTE Sorter_Motor' },
    { m: ['XIC Scan_Eye'], o: 'FFL Scan_Lane Trk1_FIFO' },
    { m: ['XIC L1_Eye'], o: 'FFU Trk1_FIFO L1_Box' },
    { m: ['XIC L1_Eye', 'EQU L1_Box 1'], o: 'OTE Divert1_Sol' },
    { m: ['XIC L1_Eye', 'NEQ L1_Box 1'], o: 'FFL L1_Box Trk2_FIFO' },
    { m: ['XIC L2_Eye'], o: 'FFU Trk2_FIFO L2_Box' },
    { m: ['XIC L2_Eye', 'EQU L2_Box 2'], o: 'OTE Divert2_Sol' }
  ],
  hint: 'Add two rungs at the top: XIC L1_Eye, TON L1_DB 0.1s and XIC L2_Eye, TON L2_DB 0.1s. Then change every other XIC L1_Eye to XIC L1_DB.DN and every XIC L2_Eye to XIC L2_DB.DN.',
  done: "Shiny totes, matte totes, a tote with a mylar balloon taped to it (don't ask). All in the right lanes. The vendor's keeping the shiny wrap. We don't care anymore.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300],
    ['feed', [1, 2, 3, 2, 1, 2]], ['sortrun', 50000, 'Plain boxes first: every one in the right place.'],
    ['feed', [2, { lane: 1, shiny: true }, 2, 3, { lane: 2, shiny: true }, 1, 3, { lane: 3, shiny: true }, 2, 1]], ['sortrun', 60000, 'Mixed batch with shiny totes: every box, and every box after a shiny one, in the right place.']
  ]
},
{
  id: 'full-sort', week: 9, kind: 'build',
  title: 'Lane Full',
  from: 'Dale, Maintenance Supervisor',
  story: "The full returns sorter. Three divert lanes and the end. Each lane has a FULL eye at the bottom of its chute: if the chute is backed up, don't divert into it, send the box to the end so it can go around again. Count every box that reaches the end on the REJECTS display so the lead knows how bad it is. No shiny totes on this one. You're welcome.",
  goal: ['Lanes 1, 2 and 3 divert their own boxes.', 'If a lane is FULL, its boxes ride to the end instead.', 'Everything else to the end.', 'REJECTS counts every box that reaches the end eye.'],
  learn: [
    { sym: '★', name: 'Week 9 boss', text: 'Three lanes of the same pattern, plus the full checks and a counter. A full lane changes two rungs at that lane: the divert AND what gets passed on.' }
  ],
  io: {
    in: [
      { tag: 'Run_Sel', label: 'RUN', kind: 'sel', on: 'Run', off: 'Off' },
      { tag: 'L1_Full', label: 'LANE 1 FULL', kind: 'sel', on: 'Full', off: 'OK' },
      { tag: 'L2_Full', label: 'LANE 2 FULL', kind: 'sel', on: 'Full', off: 'OK' },
      { tag: 'L3_Full', label: 'LANE 3 FULL', kind: 'sel', on: 'Full', off: 'OK' },
      { tag: 'Scan_Eye', label: 'SCANNER EYE', kind: 'eye' },
      { tag: 'Scan_Lane', label: 'SCANNER LANE', kind: 'scan' },
      { tag: 'L1_Eye', label: 'LANE 1 EYE', kind: 'eye' },
      { tag: 'L2_Eye', label: 'LANE 2 EYE', kind: 'eye' },
      { tag: 'L3_Eye', label: 'LANE 3 EYE', kind: 'eye' },
      { tag: 'End_Eye', label: 'END EYE', kind: 'eye' }
    ],
    out: [
      { tag: 'Sorter_Motor', label: 'SORTER', kind: 'motor' },
      { tag: 'Divert1_Sol', label: 'DIVERT 1', kind: 'sol' },
      { tag: 'Divert2_Sol', label: 'DIVERT 2', kind: 'sol' },
      { tag: 'Divert3_Sol', label: 'DIVERT 3', kind: 'sol' }
    ],
    bits: ['End_ONS'],
    ints: [{ tag: 'L1_Box', label: 'AT LANE 1', start: 0 }, { tag: 'L2_Box', label: 'AT LANE 2', start: 0 }, { tag: 'L3_Box', label: 'AT LANE 3', start: 0 }, { tag: 'Rejects', label: 'REJECTS', start: 0 }],
    fifos: [{ tag: 'Trk1_FIFO', len: 8 }, { tag: 'Trk2_FIFO', len: 8 }, { tag: 'Trk3_FIFO', len: 8 }],
    sorter: { motor: 'Sorter_Motor', speed: 25, len: 6, gap: 10,
      scanner: { at: 6, eye: 'Scan_Eye', lane: 'Scan_Lane' },
      lanes: [{ n: 1, at: 30, eye: 'L1_Eye', divert: 'Divert1_Sol', full: 'L1_Full' }, { n: 2, at: 52, eye: 'L2_Eye', divert: 'Divert2_Sol', full: 'L2_Full' }, { n: 3, at: 74, eye: 'L3_Eye', divert: 'Divert3_Sol', full: 'L3_Full' }],
      end: { at: 94, eye: 'End_Eye' } }
  },
  tools: ['XIC', 'XIO', 'OTE', 'ONS', 'EQU', 'NEQ', 'GRT', 'LES', 'MOV', 'ADD', 'FFL', 'FFU', 'RES', 'TON', 'BRANCH'], par: 33,
  hint: 'Per lane n: XIC Ln_Eye, FFU into Ln_Box. Then XIC Ln_Eye, EQU Ln_Box n, XIO Ln_Full, OTE Divertn_Sol. Then (lanes 1-2) XIC Ln_Eye, then NEQ Ln_Box n with a branch XIC Ln_Full under it, FFL Ln_Box into the next FIFO. Last rung: XIC End_Eye, ONS End_ONS, ADD Rejects + 1 into Rejects.',
  done: "Ran the whole returns backlog through it overnight. Three lanes, full chutes, the works. Lead says REJECTS was 41 out of 2,200 and every one of them was a chute that was actually full. That's the sorter. You built the sorter.",
  tests: [
    ['set', 'Run_Sel', 1], ['wait', 300],
    ['feed', [1, 2, 3, 4, 2, 1, 3, 3, 1, 2]], ['sortrun', 60000, 'All lanes open: every box in its lane, the lane 4 box to the end.'],
    ['expectN', { Rejects: 1 }, 'One box reached the end: REJECTS = 1.'],
    ['set', 'L2_Full', 1],
    ['feed', [2, 1, { lane: 2, expect: 'end' }, 3, 2, 1].map(x => x === 2 ? { lane: 2, expect: 'end' } : x)], ['sortrun', 60000, 'Lane 2 is FULL: lane 2 boxes ride to the end. Lanes 1 and 3 still sort normally.'],
    ['expectN', { Rejects: 4 }, 'Three more lane 2 boxes went to the end: REJECTS = 4.'],
    ['set', 'L2_Full', 0], ['set', 'L3_Full', 1],
    ['feed', [3, 2, 2, 3, 1].map(x => x === 3 ? { lane: 3, expect: 'end' } : x)], ['sortrun', 60000, 'Lane 2 cleared, lane 3 FULL now: lane 2 sorts again, lane 3 boxes to the end.'],
    ['expectN', { Rejects: 6 }, 'REJECTS = 6.']
  ]
}
];
