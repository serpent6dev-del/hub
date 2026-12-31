'use strict';
/* Serpent6DEV, the hub (DEC-083): the numbers behind the pages. Pure functions: no page, no network.
   data: the answer of app/stats/Code.gs to "all". The rows of the Sheet come as lists:
     days      [day, game, players, installs, started, won, lost, left, minutes]
     months    [month, game, players, new players, installs, started, won, lost, left, minutes]
     missions  [month, mission, players, started, won, lost, left, minutes] */
(root => {
  // the short names. The page shows a game when hub/projects.json has it
  const GAMES = { vs: 'EVS', wsz: 'WSZ', rs: 'RS', kr: 'Kommirünnak', tr: 'Tartu rahu', tvr: 'Tank vs Romans' };
  const KIND = {
    error: 'viga',
    promise: 'viga',
    caught: 'viga',
    freeze: 'hangumine',
    slow: 'aeglane mäng',
    crash: 'kokkujooksmine',
    player: 'mängija teade'
  };
  const WHY = {
    stuck: 'Üksus ei liigu või ei täida käsku',
    goal: 'Ülesanne ei lähe täidetuks',
    look: 'Pilt on vale',
    text: 'Tekst on vale',
    slow: 'Mäng on aeglane',
    hard: 'Mäng on liiga raske',
    easy: 'Mäng on liiga kerge',
    other: 'Midagi muud',
    // only the games without units: Kommirünnak, Tartu rahu, and the second one also Tank vs Romans
    task: 'Ülesanne või vastus on vale',
    control: 'Juhtimine ei tööta',
    sound: 'Heli ei kosta' // only Tank vs Romans
  };
  const OPEN = ['tagasi', 'uus', 'töös'];
  const PRIO = ['kõrge', 'tavaline', 'madal'];
  const gameOf = mission => /^(vs|rs|kr|tvr|tr)/.exec(mission)?.[0] || 'wsz';
  const sum = (rows, i) => rows.reduce((a, x) => a + (Number(x[i]) || 0), 0);

  function totals(data, game) {
    const m = data.months.filter(x => x[1] === game);
    return { players: sum(m, 3), battles: sum(m, 5), hours: Math.round(sum(m, 9) / 6) / 10, installs: sum(m, 4) };
  }
  // one number per day for the last n days, also for days without a battle. today: "2026-12-17"
  function daily(data, game, column, n, today) {
    const by = new Map(data.days.filter(x => x[1] === game).map(x => [x[0], Number(x[column]) || 0])),
      end = Date.parse(`${today}T00:00:00Z`);
    return Array.from({ length: n }, (_, i) => {
      const day = new Date(end - (n - 1 - i) * 864e5).toISOString().slice(0, 10);
      return { day, value: by.get(day) || 0 };
    });
  }
  // the missions of one game over the given months (all months without a list), with the share of won battles
  function missions(data, game, month) {
    const by = new Map();
    for (const x of data.missions) {
      if (gameOf(x[1]) !== game || (month && x[0] !== month)) continue;
      const o = by.get(x[1]) || { id: x[1], started: 0, won: 0, lost: 0, left: 0, minutes: 0 };
      o.started += x[3];
      o.won += x[4];
      o.lost += x[5];
      o.left += x[6];
      o.minutes += x[7];
      by.set(x[1], o);
    }
    return [...by.values()]
      .map(o => ({ ...o, share: o.won + o.lost ? Math.round((100 * o.won) / (o.won + o.lost)) : null }))
      .sort((a, b) => b.started - a.started || (a.id < b.id ? -1 : 1));
  }
  // the errors that need work first: an error that came back, then the new ones, then by the number of reports
  function bugs(data, o = {}) {
    const rank = b => (OPEN.includes(b.status) ? OPEN.indexOf(b.status) : 9);
    return data.bugs
      .filter(b => (!o.game || b.g === o.game) && (o.done || OPEN.includes(b.status)))
      .sort((a, b) => rank(a) - rank(b) || b.n - a.n || (a.last < b.last ? 1 : -1));
  }
  function tasks(data, o = {}) {
    const state = ['töös', 'ootel', 'tehtud'];
    return data.tasks
      .filter(t => (!o.game || t.project === o.game) && (o.done || t.status !== 'tehtud'))
      .sort((a, b) => state.indexOf(a.status) - state.indexOf(b.status) || PRIO.indexOf(a.prio) - PRIO.indexOf(b.prio) || a.id - b.id);
  }
  // the title of an error in words
  function bugTitle(b) {
    if (b.kind === 'player') return WHY[String(b.msg).split(':')[0]] || 'Mängija teade';
    if (b.kind === 'freeze') return 'Mäng hangus mitmeks sekundiks';
    if (b.kind === 'slow') return 'Mäng on väga aeglane';
    if (b.kind === 'crash') return 'Mäng lõppes lahingu ajal ootamatult';
    return `${b.name}: ${b.msg}`;
  }
  // what the player wrote in a report by hand: "control: tvr01: the text". It is a text of a stranger, so it never goes into order()
  const said = b => (b.kind === 'player' ? /^[a-z]+: [^:]*: ([\s\S]*)$/.exec(String(b.msg))?.[1] || '' : '');
  // the releases of GitHub: the newest one and the downloads of the Windows and Android files
  function releases(list) {
    const all = (Array.isArray(list) ? list : []).map(r => {
      const n = end => (r.assets || []).filter(a => a.name.endsWith(end)).reduce((a, x) => a + x.download_count, 0);
      return { tag: r.tag_name, day: String(r.published_at || '').slice(0, 10), url: r.html_url, windows: n('.exe'), android: n('.apk') };
    });
    return { list: all, windows: all.reduce((a, r) => a + r.windows, 0), android: all.reduce((a, r) => a + r.android, 0), newest: all[0] || null };
  }
  // what the maker can paste into Claude Code
  const order = b => `Paranda viga ${b.k} (${GAMES[b.g] || b.g}): ${bugTitle(b)}. Koht: ${b.at || 'teadmata'}. Loe teade käsuga: node tools/hub.js bug ${b.k}`;

  const M = { GAMES, KIND, WHY, OPEN, PRIO, gameOf, totals, daily, missions, bugs, tasks, bugTitle, said, releases, order };
  if (typeof module !== 'undefined') module.exports = M;
  else root.HubModel = M;
})(typeof window === 'undefined' ? globalThis : window);
