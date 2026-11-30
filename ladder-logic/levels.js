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
                  gauge = analog level the PLC reads as a number. It moves on
                  its own: start, rate (per second), by: { Output_Tag: rate }
                  while that output is on, min, max, unit
             out: { tag, label, kind: lamp | motor | horn | sol, color }
             bits / timers / counters: internal tag names
             ints:  { tag, label, start } integer tags, shown as readouts
             show:  { tag, label } extra readouts, e.g. 'Box_CTR.ACC'
     tools   instructions allowed: XIC XIO OTE OTL OTU TON CTU RES BRANCH
             ONS GRT LES GEQ LEQ EQU NEQ MOV ADD SUB
     par     instruction count for the "tight code" star
     start   optional starting program (rungs, see RUNG FORMAT)
     hint    shown if the player asks (caps that level at 2 stars)
     done    what the boss says when it passes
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
   ===================================================================== */

window.WEEKS = [
  { n: 1, name: 'Week 1 · Push Buttons & Lights' },
  { n: 2, name: 'Week 2 · Making It Remember' },
  { n: 3, name: 'Week 3 · Timers' },
  { n: 4, name: 'Week 4 · Counting' },
  { n: 5, name: 'Week 5 · The Line' },
  { n: 6, name: 'Week 6 · Numbers & One-Shots' }
];

window.LEVELS = [
/* ------------------------------------------------------------ WEEK 1 */
{
  id: 'lamp-test', week: 1, kind: 'build',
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
}
];
