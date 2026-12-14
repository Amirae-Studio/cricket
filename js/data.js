'use strict';
/* Willow Kings 2027 — teams, players, deliveries, field presets (all player names are fictional) */
window.G = window.G || {};
(function (G) {
  // [name, role, batSkill, bowlType, bowlSkill, hand]
  // bowlType: fast | medium | off | leg | null
  const T = (id, name, code, shirt, trim, helmet, skin, players) => ({ id, name, code, shirt, trim, helmet, skin, players: players.map((p, i) => Object.assign({ name: p[0], role: p[1], bat: p[2], bowl: p[3], bowlSkill: p[4], hand: p[5] === 'L' ? -1 : 1, arm: 1, num: [7, 10, 3, 9, 12, 21, 11, 99, 66, 14, 27][i] }, p[6] || {})) });

  G.TEAMS = [
    T('IND', 'India', 'IND', '#1f5fd1', '#ff8a1f', '#14306e', ['#a06a45', '#8d5a3b', '#b07a52'], [
      ['Rohit Sharma', 'BAT', 89, 'off', 35, 'R', { num: 45, beard: 2, w: 1.15, h: 0.97 }],
      ['Shubman Gill', 'BAT', 88, null, 0, 'R', { num: 77, beard: 1, hair: 'spiky', w: 0.95, h: 1.0 }],
      ['Virat Kohli', 'BAT', 93, 'medium', 30, 'R', { num: 18, beard: 2, hair: 'spiky', w: 1.0, h: 0.99 }],
      ['Shreyas Iyer', 'BAT', 85, 'leg', 30, 'R', { num: 41, beard: 2, w: 1.0, h: 1.03 }],
      ['KL Rahul', 'WK', 84, null, 0, 'R', { num: 1, beard: 2, w: 0.98, h: 1.02 }],
      ['Hardik Pandya', 'AR', 81, 'medium', 80, 'R', { num: 33, beard: 2, hair: 'spiky', hairCol: '#8a5a2a', w: 1.03, h: 1.02 }],
      ['Axar Patel', 'AR', 72, 'lao', 84, 'L', { num: 20, beard: 2, w: 1.06, h: 1.02, arm: -1 }],
      ['Washington Sundar', 'AR', 68, 'off', 80, 'L', { num: 5, beard: 1, hair: 'long', w: 0.94, h: 1.05 }],
      ['Kuldeep Yadav', 'BOWL', 30, 'law', 86, 'L', { num: 23, beard: 0, w: 0.95, h: 0.93, arm: -1 }],
      ['Jasprit Bumrah', 'BOWL', 22, 'fast', 96, 'R', { num: 93, beard: 1, w: 0.95, h: 1.0 }],
      ['Mohammed Siraj', 'BOWL', 20, 'fast', 87, 'R', { num: 73, beard: 2, w: 0.97, h: 1.0 }]]),
    T('AUS', 'Australia', 'AUS', '#f3c614', '#0e6b3a', '#0e5a32', ['#f0c8a8', '#e8b892', '#d9a47c'], [
      ["Travis Head", "BAT", 88, "off", 40, "L", { num: 62 }],
      ["Mitchell Marsh", "AR", 82, "medium", 68, "R", { num: 8 }],
      ["Steve Smith", "BAT", 89, "leg", 25, "R", { num: 49 }],
      ["Marnus Labuschagne", "BAT", 84, "leg", 30, "R", { num: 33 }],
      ["Josh Inglis", "WK", 80, null, 0, "R", { num: 48 }],
      ["Glenn Maxwell", "AR", 80, "off", 72, "R", { num: 32 }],
      ["Cameron Green", "AR", 78, "fast", 74, "R", { num: 14, h: 1.08 }],
      ["Pat Cummins", "BOWL", 40, "fast", 92, "R", { num: 30 }],
      ["Mitchell Starc", "BOWL", 32, "fast", 91, "L", { num: 56, arm: -1, h: 1.06 }],
      ["Adam Zampa", "BOWL", 25, "leg", 86, "R", { num: 88 }],
      ["Josh Hazlewood", "BOWL", 18, "fast", 90, "L", { num: 38, arm: 1 }]]),
    T('ENG', 'England', 'ENG', '#1b2d6b', '#d7263d', '#101b44', ['#f2cfb2', '#e7bd9b', '#9a6a4c'], [
      ["Ben Duckett", "BAT", 85, null, 0, "L", { num: 17 }],
      ["Phil Salt", "BAT", 84, null, 0, "R", { num: 61 }],
      ["Joe Root", "BAT", 91, "off", 42, "R", { num: 66 }],
      ["Harry Brook", "BAT", 88, "medium", 20, "R", { num: 88 }],
      ["Jos Buttler", "WK", 87, null, 0, "R", { num: 63 }],
      ["Ben Stokes", "AR", 84, "fast", 76, "L", { num: 55 }],
      ["Jacob Bethell", "AR", 74, "lao", 62, "L", { num: 4, arm: -1 }],
      ["Brydon Carse", "BOWL", 42, "fast", 80, "R", { num: 92 }],
      ["Jofra Archer", "BOWL", 35, "fast", 91, "R", { num: 22 }],
      ["Adil Rashid", "BOWL", 38, "leg", 85, "R", { num: 95 }],
      ["Mark Wood", "BOWL", 22, "fast", 88, "R", { num: 33 }]]),
    T('PAK', 'Pakistan', 'PAK', '#0b7a3e', '#c9f27a', '#06401f', ['#b98262', '#a77253', '#c48f6c'], [
      ["Saim Ayub", "BAT", 82, "off", 55, "L", { num: 98 }],
      ["Fakhar Zaman", "BAT", 83, null, 0, "L", { num: 39 }],
      ["Babar Azam", "BAT", 90, null, 0, "R", { num: 56 }],
      ["Mohammad Rizwan", "WK", 85, null, 0, "R", { num: 16 }],
      ["Salman Agha", "AR", 76, "off", 66, "R", { num: 7 }],
      ["Khushdil Shah", "AR", 70, "lao", 55, "L", { num: 47, arm: -1 }],
      ["Shadab Khan", "AR", 68, "leg", 80, "R", { num: 7 }],
      ["Shaheen Afridi", "BOWL", 30, "fast", 91, "L", { num: 10, arm: -1, h: 1.07 }],
      ["Haris Rauf", "BOWL", 22, "fast", 86, "R", { num: 97 }],
      ["Naseem Shah", "BOWL", 24, "fast", 87, "R", { num: 71 }],
      ["Abrar Ahmed", "BOWL", 15, "leg", 82, "R", { num: 40 }]]),
    T('RSA', 'South Africa', 'RSA', '#0f6b46', '#f5c400', '#0a4a30', ['#5e3b28', '#f0cdb0', '#8a5a3e'], [
      ["Quinton de Kock", "WK", 86, null, 0, "L", { num: 12 }],
      ["Aiden Markram", "BAT", 85, "off", 52, "R", { num: 4 }],
      ["Temba Bavuma", "BAT", 82, null, 0, "R", { num: 11, h: 0.92 }],
      ["Rassie van der Dussen", "BAT", 84, null, 0, "R", { num: 72 }],
      ["Heinrich Klaasen", "BAT", 88, null, 0, "R", { num: 45 }],
      ["David Miller", "BAT", 85, null, 0, "L", { num: 10 }],
      ["Marco Jansen", "AR", 70, "fast", 84, "L", { num: 70, arm: -1, h: 1.12 }],
      ["Keshav Maharaj", "BOWL", 35, "lao", 85, "R", { num: 16, arm: -1 }],
      ["Kagiso Rabada", "BOWL", 32, "fast", 92, "L", { num: 25, arm: 1 }],
      ["Lungi Ngidi", "BOWL", 18, "fast", 84, "R", { num: 22 }],
      ["Tabraiz Shamsi", "BOWL", 12, "law", 82, "R", { num: 99, arm: -1 }]]),
    T('NZL', 'New Zealand', 'NZL', '#14161c', '#9fe7ff', '#08090c', ['#f1cfb0', '#e5bb98', '#a36f4e'], [
      ["Devon Conway", "BAT", 85, null, 0, "L", { num: 88 }],
      ["Rachin Ravindra", "AR", 84, "lao", 64, "L", { num: 8, arm: -1 }],
      ["Kane Williamson", "BAT", 90, "off", 32, "R", { num: 22 }],
      ["Daryl Mitchell", "BAT", 85, "medium", 45, "R", { num: 75 }],
      ["Tom Latham", "WK", 82, null, 0, "L", { num: 48 }],
      ["Glenn Phillips", "AR", 80, "off", 66, "R", { num: 23 }],
      ["Michael Bracewell", "AR", 72, "off", 72, "L", { num: 4 }],
      ["Mitchell Santner", "AR", 66, "lao", 85, "L", { num: 74, arm: -1 }],
      ["Matt Henry", "BOWL", 30, "fast", 87, "R", { num: 21 }],
      ["Lockie Ferguson", "BOWL", 22, "fast", 87, "R", { num: 69 }],
      ["Will O'Rourke", "BOWL", 12, "fast", 81, "R", { num: 82, h: 1.1 }]]),
    T('SRL', 'Sri Lanka', 'SRL', '#14307a', '#ffc72c', '#0b1d4d', ['#8a5a3c', '#9c6747', '#7a4d33'], [
      ["Pathum Nissanka", "BAT", 85, null, 0, "R", { num: 18 }],
      ["Kusal Mendis", "WK", 84, null, 0, "R", { num: 13 }],
      ["Kusal Perera", "BAT", 80, null, 0, "L", { num: 55 }],
      ["Charith Asalanka", "BAT", 83, "off", 45, "L", { num: 72 }],
      ["Kamindu Mendis", "AR", 80, "off", 56, "L", { num: 42 }],
      ["Janith Liyanage", "AR", 74, "medium", 55, "R", { num: 19 }],
      ["Wanindu Hasaranga", "AR", 66, "leg", 89, "R", { num: 49 }],
      ["Maheesh Theekshana", "BOWL", 30, "off", 85, "R", { num: 61 }],
      ["Dushmantha Chameera", "BOWL", 25, "fast", 83, "R", { num: 5 }],
      ["Matheesha Pathirana", "BOWL", 14, "fast", 85, "R", { num: 81 }],
      ["Dilshan Madushanka", "BOWL", 12, "fast", 80, "R", { num: 91, arm: -1 }]]),
    T('WIN', 'West Indies', 'WIN', '#7a1430', '#ffcf3a', '#4a0a1c', ['#4a2d20', '#5b3727', '#3e251a'], [
      ["Brandon King", "BAT", 82, null, 0, "R", { num: 53 }],
      ["Evin Lewis", "BAT", 81, null, 0, "L", { num: 17 }],
      ["Shai Hope", "WK", 87, null, 0, "R", { num: 4 }],
      ["Nicholas Pooran", "BAT", 86, null, 0, "L", { num: 29 }],
      ["Shimron Hetmyer", "BAT", 82, null, 0, "L", { num: 2 }],
      ["Rovman Powell", "BAT", 80, "medium", 35, "R", { num: 14, h: 1.06 }],
      ["Roston Chase", "AR", 75, "off", 72, "R", { num: 11 }],
      ["Romario Shepherd", "AR", 72, "medium", 76, "R", { num: 40 }],
      ["Akeal Hosein", "BOWL", 40, "lao", 83, "L", { num: 10, arm: -1 }],
      ["Alzarri Joseph", "BOWL", 28, "fast", 87, "R", { num: 7, h: 1.07 }],
      ["Jayden Seales", "BOWL", 14, "fast", 82, "R", { num: 91 }]]),
  ];

  // Deliveries. swing: + = into the batter (inswing), - = away (outswing).  turn: world-x lateral m/s after bounce (+ = off-break direction for a right-arm bowler)
  G.DELIVERIES = {
    fast: [
      { id: 'normal', label: 'Stock', key: '1', speed: 1.0, swing: 0, turn: 0 },
      { id: 'inswing', label: 'Inswing', key: '2', speed: 0.97, swing: 1, turn: 0 },
      { id: 'outswing', label: 'Outswing', key: '3', speed: 0.97, swing: -1, turn: 0 },
      { id: 'yorker', label: 'Yorker', key: '4', speed: 1.02, swing: 0, turn: 0, length: 1.1 },
      { id: 'bouncer', label: 'Bouncer', key: '5', speed: 1.03, swing: 0, turn: 0, length: 10.3 },
      { id: 'slower', label: 'Slower', key: '6', speed: 0.76, swing: 0, turn: 0 }
    ],
    medium: [
      { id: 'normal', label: 'Stock', key: '1', speed: 1.0, swing: 0, turn: 0 },
      { id: 'inswing', label: 'Inswing', key: '2', speed: 0.98, swing: 1.25, turn: 0 },
      { id: 'outswing', label: 'Outswing', key: '3', speed: 0.98, swing: -1.25, turn: 0 },
      { id: 'cutter', label: 'Cutter', key: '4', speed: 0.86, swing: 0, turn: -0.7 },
      { id: 'yorker', label: 'Yorker', key: '5', speed: 1.0, swing: 0, turn: 0, length: 1.1 },
      { id: 'slower', label: 'Knuckle', key: '6', speed: 0.74, swing: 0.3, turn: 0 }
    ],
    off: [
      { id: 'offbreak', label: 'Off-break', key: '1', speed: 1.0, swing: 0, turn: 1.3 },
      { id: 'doosra', label: 'Doosra', key: '2', speed: 0.97, swing: 0, turn: -1.1 },
      { id: 'arm', label: 'Arm ball', key: '3', speed: 1.12, swing: -0.5, turn: 0.1 },
      { id: 'top', label: 'Top-spin', key: '4', speed: 1.0, swing: 0, turn: 0.2, bounce: 1.25 },
      { id: 'flight', label: 'Flighted', key: '5', speed: 0.86, swing: 0, turn: 1.5, loop: 1 },
      { id: 'quick', label: 'Quicker', key: '6', speed: 1.22, swing: 0, turn: 0.6 }
    ],
    leg: [
      { id: 'legbreak', label: 'Leg-break', key: '1', speed: 1.0, swing: 0, turn: -1.45 },
      { id: 'googly', label: 'Googly', key: '2', speed: 0.98, swing: 0, turn: 1.2 },
      { id: 'flipper', label: 'Flipper', key: '3', speed: 1.12, swing: 0, turn: -0.15, bounce: 0.75 },
      { id: 'top', label: 'Top-spin', key: '4', speed: 1.0, swing: 0, turn: -0.2, bounce: 1.3 },
      { id: 'flight', label: 'Flighted', key: '5', speed: 0.85, swing: 0, turn: -1.65, loop: 1 },
      { id: 'quick', label: 'Quicker', key: '6', speed: 1.2, swing: 0, turn: -0.6 }
    ]
  };

  G.DELIVERIES.lao = [
    { id: 'stock', label: 'Left-arm spin', key: '1', speed: 1.0, swing: 0, turn: -1.4 },
    { id: 'arm', label: 'Arm ball', key: '2', speed: 1.12, swing: 0.4, turn: 0.15 },
    { id: 'carrom', label: 'Carrom ball', key: '3', speed: 1.0, swing: 0, turn: 1.1 },
    { id: 'top', label: 'Top-spin', key: '4', speed: 1.0, swing: 0, turn: -0.25, bounce: 1.25 },
    { id: 'flight', label: 'Flighted', key: '5', speed: 0.86, swing: 0, turn: -1.6, loop: 1 },
    { id: 'quick', label: 'Quicker', key: '6', speed: 1.2, swing: 0, turn: -0.6 }];
  G.DELIVERIES.law = [
    { id: 'stock', label: 'Chinaman', key: '1', speed: 1.0, swing: 0, turn: 1.45 },
    { id: 'wrong', label: "Wrong'un", key: '2', speed: 0.98, swing: 0, turn: -1.2 },
    { id: 'flipper', label: 'Flipper', key: '3', speed: 1.12, swing: 0, turn: 0.15, bounce: 0.75 },
    { id: 'top', label: 'Top-spin', key: '4', speed: 1.0, swing: 0, turn: 0.2, bounce: 1.3 },
    { id: 'flight', label: 'Flighted', key: '5', speed: 0.85, swing: 0, turn: 1.65, loop: 1 },
    { id: 'quick', label: 'Quicker', key: '6', speed: 1.2, swing: 0, turn: 0.6 }];
  G.BOWL_SPEED = { fast: 38.5, medium: 34.0, off: 23.5, leg: 22.5, lao: 23.5, law: 22.5 }; // m/s
  G.BOWL_NAME = { fast: 'Fast', medium: 'Swing', off: 'Off-spin', leg: 'Leg-spin', lao: 'Left-arm spin', law: 'Left-arm wrist spin' };
  G.isSpinType = k => k === 'off' || k === 'leg' || k === 'lao' || k === 'law';
  // deterministic cartoon looks for players without a hand-made look
  const HAIRS = ['short', 'short', 'spiky', 'long', 'short'], HAIRC = ['#1c1410', '#2b1d14', '#4a3020', '#1c1410', '#6b4a2a', '#b8883e'];
  G.TEAMS.forEach((t, ti) => t.players.forEach((p, i) => {
    const r = n => { const x = Math.sin((ti + 1) * 91.7 + i * 13.3 + n * 7.1) * 43758.5; return x - Math.floor(x); };
    if (p.beard === undefined) p.beard = r(1) < 0.35 ? 2 : r(1) < 0.6 ? 1 : 0;
    if (!p.hair) p.hair = HAIRS[(r(2) * HAIRS.length) | 0];
    if (!p.hairCol) p.hairCol = t.id === 'ENG' || t.id === 'AUS' || t.id === 'NZL' ? HAIRC[(r(3) * HAIRC.length) | 0] : HAIRC[(r(3) * 3) | 0];
    if (!p.w) p.w = 0.92 + r(4) * 0.2;
    if (!p.h) p.h = 0.93 + r(5) * 0.12;
  }));

  // Field positions: a = degrees from straight (+ = off side, 180 = behind), d = metres from striker's stumps
  const F = (n, a, d) => ({ n, a, d });
  G.FIELDS = {
    pace: {
      attacking: [F('1st Slip', 162, 16.5), F('2nd Slip', 157, 16.5), F('3rd Slip', 151, 16.8), F('Gully', 128, 17), F('Point', 95, 22), F('Cover', 60, 25), F('Mid-off', 18, 26), F('Mid-on', -18, 26), F('Fine Leg', -150, 58)],
      balanced: [F('Slip', 160, 16.5), F('Point', 95, 24), F('Cover', 58, 26), F('Mid-off', 18, 27), F('Mid-on', -18, 27), F('Midwicket', -60, 26), F('Square Leg', -95, 24), F('Fine Leg', -152, 58), F('Third Man', 145, 58)],
      defensive: [F('Third Man', 140, 60), F('Deep Point', 95, 61), F('Deep Cover', 55, 62), F('Long-off', 14, 63), F('Long-on', -14, 63), F('Deep Midwkt', -55, 62), F('Deep Square', -95, 60), F('Fine Leg', -150, 58), F('Cover', 62, 25)]
    },
    spin: {
      attacking: [F('Slip', 165, 4.5), F('Silly Point', 85, 6), F('Short Leg', -80, 6), F('Point', 100, 22), F('Cover', 55, 24), F('Mid-off', 15, 25), F('Mid-on', -15, 25), F('Midwicket', -60, 24), F('Deep Square', -100, 58)],
      balanced: [F('Slip', 165, 4.5), F('Point', 98, 22), F('Cover', 58, 24), F('Mid-off', 16, 25), F('Mid-on', -16, 25), F('Midwicket', -58, 24), F('Square Leg', -100, 22), F('Long-on', -18, 62), F('Deep Cover', 50, 60)],
      defensive: [F('Short Fine', -155, 22), F('Point', 98, 22), F('Deep Cover', 55, 61), F('Long-off', 12, 63), F('Long-on', -12, 63), F('Deep Midwkt', -55, 62), F('Deep Square', -100, 60), F('Cover', 60, 24), F('Midwicket', -60, 24)]
    }
  };

  G.DIFF = {
    easy: { name: 'Easy', aiSpeed: 0.88, aiAcc: 0.34, window: 1.45, aiBatSigma: 0.058, aiCatch: 0.72, userCatch: 0.97, meter: 1.6, showPitch: 'always', aiAggro: 0.8, umpAcc: 0.95 },
    medium: { name: 'Medium', aiSpeed: 0.97, aiAcc: 0.2, window: 1.1, aiBatSigma: 0.044, aiCatch: 0.86, userCatch: 0.92, meter: 2.3, showPitch: 'brief', aiAggro: 1.0, umpAcc: 0.9 },
    hard: { name: 'Hard', aiSpeed: 1.05, aiAcc: 0.1, window: 0.85, aiBatSigma: 0.03, aiCatch: 0.94, userCatch: 0.86, meter: 3.2, showPitch: 'never', aiAggro: 1.08, umpAcc: 0.86 }
  };
})(window.G);
