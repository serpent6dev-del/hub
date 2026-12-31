'use strict';
/* Serpent6DEV, the hub (DEC-083): the page. It holds no data. After the password it asks app/stats/Code.gs for the numbers, and
   GitHub for the releases. Texts of error reports come from strangers: they go on the page only as text, never as HTML. */
(() => {
  const M = window.HubModel;
  const API = document.querySelector('meta[name=hub-api]').content,
    KEEP = 's6hub';
  const $ = id => document.getElementById(id);

  // one element. Children are elements or text
  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false));
    return e;
  }
  const SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, props, ...kids) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }
  // the games that the page shows, in a fixed order, so each game keeps its place and its colour
  const gameIds = () => {
    const ids = Object.keys(M.GAMES).filter(g => S.data.projects.some(p => p.id === g));
    return ids.length ? ids : ['vs', 'wsz']; // before the first "tools/hub.js push"
  };
  const num = n => Number(n || 0).toLocaleString('et-EE');
  const dayText = d => `${+d.slice(8, 10)}.${+d.slice(5, 7)}.`;
  const timeText = s => `${dayText(s)}${s.slice(0, 4)} ${s.slice(11, 16)}`;
  // the time in a report is UTC, because the device can be anywhere
  const here = s => timeText(new Date(`${s}Z`).toLocaleString('sv-SE', { timeZone: 'Europe/Tallinn' }));

  // ---------------------------------------------------------------- the receiver
  const S = { token: '', data: null, releases: {}, view: 'ylevaade', game: '', done: false, month: '', bug: null, draft: '' };
  const read = () => {
    try {
      return sessionStorage.getItem(KEEP) || localStorage.getItem(KEEP) || '';
    } catch {
      return ''; // the browser gives no storage: the password is needed each time
    }
  };
  function keep(token, long) {
    S.token = token;
    try {
      sessionStorage.removeItem(KEEP);
      localStorage.removeItem(KEEP);
      if (token) (long ? localStorage : sessionStorage).setItem(KEEP, token);
    } catch {
      // without storage the session ends with the page
    }
  }
  async function ask(a, q = {}) {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ v: 1, hub: { ...q, a, token: S.token } }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    });
    const x = await r.json();
    if (x.ok) return x;
    if (x.error === 'session') {
      keep('');
      door();
    }
    throw new Error(x.error);
  }
  const SAY = {
    password: 'Parool on vale.',
    wait: 'Liiga palju valesid paroole. Proovi 15 minuti pärast uuesti.',
    code: 'See link on aegunud või juba kasutatud. Tee uus link.',
    session: 'Sisselogimine on aegunud.',
    busy: 'Server on hõivatud. Proovi uuesti.'
  };
  const problem = e => SAY[e.message] || 'Ühendust ei saanud. Kontrolli võrku ja proovi uuesti.';

  // ---------------------------------------------------------------- the password
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
  // the password stays in this browser. Only the key made from it goes out
  async function keyOf(password, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 600000 }, k, 256));
  }
  function door() {
    const code = new URLSearchParams(location.hash.slice(1)).get('setup');
    S.data = null;
    $('app').hidden = true;
    $('door').hidden = false;
    $('door-title').textContent = code ? 'Vali parool' : 'Serpent6DEV';
    $('pw2-row').hidden = !code;
    $('pw').autocomplete = code ? 'new-password' : 'current-password';
    $('door-hint').textContent = code ? 'Vähemalt 12 märki. Kolm või neli juhuslikku sõna on hea parool. Salvesta see paroolihaldurisse.' : '';
    $('door-go').textContent = code ? 'Salvesta parool' : 'Sisene';
    $('door-say').textContent = '';
    $('pw').focus();
  }
  async function enter(e) {
    e.preventDefault();
    const say = $('door-say'),
      go = $('door-go'),
      code = new URLSearchParams(location.hash.slice(1)).get('setup'),
      pw = $('pw').value;
    say.textContent = '';
    if (code && pw.length < 12) {
      say.textContent = 'Parool on liiga lühike: vaja on vähemalt 12 märki.';
      return;
    }
    if (code && pw !== $('pw2').value) {
      say.textContent = 'Paroolid ei ole ühesugused.';
      return;
    }
    go.disabled = true;
    try {
      let x;
      if (code) {
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        x = await ask('setup', { code, salt, key: await keyOf(pw, salt) });
        history.replaceState(null, '', location.pathname);
      } else {
        const s = await ask('salt');
        if (!s.ready) throw new Error('code');
        x = await ask('login', { key: await keyOf(pw, s.salt) });
      }
      keep(x.token, $('long').checked);
      $('pw').value = $('pw2').value = '';
      await load();
    } catch (err) {
      say.textContent = problem(err);
    } finally {
      go.disabled = false;
    }
  }

  // ---------------------------------------------------------------- pieces
  const chip = (text, kind) => el('span', { class: `chip ${kind || ''}` }, text);
  const STATUS = { tagasi: 'bad', uus: 'warn', töös: 'work', parandatud: 'good', 'ei paranda': '' };
  const gameTag = g => el('span', { class: `game ${g}` }, M.GAMES[g] || g);
  const tile = (value, label) => el('div', { class: 'tile' }, el('b', {}, typeof value === 'number' ? num(value) : value), el('span', {}, label));
  const link = (url, text, main) => (url ? el('a', { class: main ? 'btn main' : 'btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, text) : null);
  const empty = text => el('p', { class: 'empty' }, text);
  function table(head, rows) {
    return el(
      'div',
      { class: 'scroll' },
      el(
        'table',
        {},
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            head.map((h, i) => el('th', { class: i && h.n !== false ? 'n' : '' }, h.t || h))
          )
        ),
        el(
          'tbody',
          {},
          rows.map(r =>
            el(
              'tr',
              {},
              r.map((c, i) => el('td', { class: i && head[i].n !== false ? 'n' : '' }, typeof c === 'number' ? num(c) : c))
            )
          )
        )
      )
    );
  }
  const games = (list = ['', ...gameIds()], now = S.game) =>
    el(
      'div',
      { class: 'pick', role: 'group', 'aria-label': 'Mäng' },
      list.map(g =>
        el(
          'button',
          {
            class: now === g ? 'on' : '',
            'aria-pressed': String(now === g),
            onclick: () => {
              S.game = g;
              draw();
            }
          },
          g ? M.GAMES[g] : 'Kõik'
        )
      )
    );

  // games played per day: one line for each game, with the values of a day under the pointer
  function chart(series) {
    const W = 720,
      H = 220,
      L = 34,
      B = 24,
      T = 12,
      R = 14,
      n = series[0].points.length,
      top = Math.max(4, ...series.flatMap(s => s.points.map(p => p.value))),
      step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000].find(x => top / x <= 4) || 10000,
      max = Math.ceil(top / step) * step,
      x = i => L + ((W - L - R) * i) / (n - 1),
      y = v => T + (H - T - B) * (1 - v / max);
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Alustatud mängukordi päevas' });
    for (let v = 0; v <= max; v += step) {
      const label = svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' });
      label.textContent = num(v);
      root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), label);
    }
    for (let i = 0; i < n; i += 7) {
      const label = svg('text', { x: x(i), y: H - 6, 'text-anchor': i ? 'middle' : 'start' });
      label.textContent = dayText(series[0].points[i].day);
      root.append(label);
    }
    for (const s of series) {
      root.append(svg('path', { d: s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(''), class: `line ${s.id}` }));
      root.append(svg('circle', { cx: x(n - 1), cy: y(s.points[n - 1].value), r: 4.5, class: `dot ${s.id}` }));
    }
    const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }),
      tip = el('div', { class: 'tip', hidden: true });
    root.append(cross);
    const box = el('div', { class: 'plot' }, root, tip);
    const at = e => {
      const r = root.getBoundingClientRect(),
        i = Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / (n - 1)))));
      cross.setAttribute('x1', x(i));
      cross.setAttribute('x2', x(i));
      cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.replaceChildren(el('b', {}, dayText(series[0].points[i].day)), ...series.map(s => el('span', {}, gameTag(s.id), ` ${num(s.points[i].value)}`)));
      tip.style.left = `${Math.min(r.width - 110, Math.max(0, (x(i) / W) * r.width + 10))}px`;
    };
    root.addEventListener('pointermove', at);
    root.addEventListener('pointerdown', at);
    root.addEventListener('pointerleave', () => {
      cross.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    });
    return el(
      'div',
      {},
      el(
        'div',
        { class: 'legend' },
        series.map(s => gameTag(s.id))
      ),
      box
    );
  }

  // ---------------------------------------------------------------- the pages
  const today = () => S.data.now.slice(0, 10);
  const project = id => S.data.projects.find(p => p.id === id) || { id, name: M.GAMES[id] };
  // the full name after the tag of a game. A game without a short name has only its tag
  const longName = p => (p.name && p.name !== M.GAMES[p.id] ? ` ${p.name}` : '');
  function overview() {
    const D = S.data,
      open = M.bugs(D),
      first = open.filter(b => b.status !== 'töös'),
      high = M.tasks(D).filter(t => t.prio === 'kõrge');
    const todo = [
      ...first
        .slice(0, 5)
        .map(b =>
          el(
            'button',
            { class: 'row tall', onclick: () => showBug(b.k) },
            chip(b.status, STATUS[b.status]),
            gameTag(b.g),
            el('span', { class: 'grow' }, M.bugTitle(b)),
            el('span', { class: 'right dim' }, `${num(b.n)} ×`)
          )
        ),
      ...high
        .slice(0, 5)
        .map(t =>
          el(
            'button',
            { class: 'row tall', onclick: () => go('tood') },
            chip('töö'),
            gameTag(t.project),
            el('span', { class: 'grow' }, t.text),
            el('span', { class: 'right dim' }, t.status)
          )
        )
    ];
    const card = id => {
      const p = project(id),
        t = M.totals(D, id),
        r = S.releases[id],
        bugs = M.bugs(D, { game: id }).length;
      return el(
        'section',
        { class: 'card' },
        el('h2', {}, gameTag(id), longName(p)),
        el('p', { class: 'dim' }, p.state || '', p.version ? ` Versioon ${p.version}.` : ''),
        el(
          'div',
          { class: 'tiles' },
          tile(t.players, 'mängijat'),
          tile(t.battles, 'mängukorda'),
          tile(t.hours, 'mängutundi'),
          // files: false is a game that is only a web page
          p.files === false ? null : tile(r ? r.windows : '–', 'Windowsi faili laaditud'),
          p.files === false ? null : tile(r ? r.android : '–', 'Androidi faili laaditud'),
          tile(bugs, 'avatud viga')
        ),
        p.next?.length
          ? el(
              'div',
              {},
              el('h3', {}, 'Järgmiseks'),
              el(
                'ul',
                {},
                p.next.map(x => el('li', {}, x))
              )
            )
          : null,
        el('div', { class: 'links' }, link(p.page, 'Ava mängu leht', true), link(p.repo, 'GitHub'), link(p.sheet, 'Tabel'))
      );
    };
    const series = gameIds().map(id => ({ id, points: M.daily(D, id, 4, 30, today()) }));
    return [
      el(
        'section',
        { class: 'card' },
        el('h2', {}, 'Vajab tähelepanu'),
        todo.length ? el('div', { class: 'list' }, todo) : empty('Uusi vigu ega kiireid töid ei ole.')
      ),
      el('div', { class: 'two' }, gameIds().map(card)),
      el(
        'section',
        { class: 'card' },
        el('h2', {}, 'Alustatud mängukordi päevas'),
        el('p', { class: 'dim' }, 'Viimased 30 päeva. Loeb ainult mängijaid, kes vastasid mängus Jah.'),
        chart(series),
        el(
          'details',
          {},
          el('summary', {}, 'Näita tabelina'),
          table(['Päev', ...gameIds().map(g => M.GAMES[g])], series[0].points.map((p, i) => [dayText(p.day), ...series.map(s => s.points[i].value)]).reverse())
        )
      )
    ];
  }
  function bugList() {
    const list = M.bugs(S.data, { game: S.game, done: S.done });
    return [
      el(
        'div',
        { class: 'tools' },
        games(),
        el(
          'label',
          { class: 'check' },
          el('input', {
            type: 'checkbox',
            checked: S.done,
            onchange: e => {
              S.done = e.target.checked;
              draw();
            }
          }),
          'Näita ka lõpetatuid'
        )
      ),
      el(
        'section',
        { class: 'card list' },
        list.length
          ? list.map(b =>
              el(
                'button',
                { class: 'row tall', onclick: () => showBug(b.k) },
                chip(b.status, STATUS[b.status]),
                gameTag(b.g),
                el(
                  'span',
                  { class: 'grow' },
                  el('b', {}, M.bugTitle(b)),
                  M.said(b) ? el('small', {}, `„${M.said(b)}“`) : null,
                  el('small', {}, [M.KIND[b.kind], b.at, b.m && `missioon ${b.m}`, b.e].filter(Boolean).join(' · '))
                ),
                el('span', { class: 'right' }, el('b', {}, `${num(b.n)} ×`), el('small', {}, dayText(b.last)))
              )
            )
          : empty('Avatud vigu ei ole.')
      )
    ];
  }
  function showBug(k) {
    S.bug = { k, reports: null, pictures: {} };
    go('vead');
    ask('bug', { k })
      .then(x => {
        if (S.bug?.k !== k) return;
        S.bug.reports = x.reports;
        draw();
        const r = x.reports.find(y => y.files.includes('picture'));
        if (r)
          return ask('file', { n: r.n, name: 'picture' }).then(f => {
            S.bug.pictures[r.n] = f.data;
            draw();
          });
      })
      .catch(e => toast(problem(e)));
  }
  function bugPage() {
    const b = S.data.bugs.find(x => x.k === S.bug.k),
      r = S.bug.reports?.[0],
      A = r?.app;
    const back = el(
      'button',
      {
        class: 'btn',
        onclick: () => {
          S.bug = null;
          draw();
        }
      },
      '← Kõik vead'
    );
    const set = status =>
      el(
        'button',
        {
          class: `btn ${b.status === status ? 'on' : ''}`,
          onclick: () =>
            act(ask('bugset', { k: b.k, status }), () => {
              b.status = status;
            })
        },
        status
      );
    const facts = (list, cls) =>
      el(
        'dl',
        { class: cls },
        list.filter(x => x[1] !== '' && x[1] !== null && x[1] !== undefined).flatMap(([a, v]) => [el('dt', {}, a), el('dd', {}, String(v))])
      );
    return [
      back,
      el(
        'section',
        { class: 'card' },
        el('h2', {}, gameTag(b.g), ` ${M.bugTitle(b)}`),
        facts([
          ['Mängija kirjutas', M.said(b)],
          ['Koht koodis', b.at],
          ['Kordi', num(b.n)],
          ['Esimene', here(b.first)],
          ['Viimane', here(b.last)],
          ['Versioonid', b.b0 === b.b1 ? b.b0 : `${b.b0} kuni ${b.b1}`],
          ['Väljaanded', b.e],
          ['Missioonid', b.m],
          ['Parandatud versioonis', b.fixed],
          ['Märkus', b.note],
          ['Vea number', b.k]
        ]),
        el('div', { class: 'links' }, ['uus', 'töös', 'parandatud', 'ei paranda'].map(set)),
        el(
          'div',
          { class: 'links' },
          el(
            'button',
            { class: 'btn main', onclick: () => navigator.clipboard.writeText(M.order(b)).then(() => toast('Kopeeritud. Kleebi see Claude Code’i.')) },
            'Kopeeri käsk Claude’ile'
          )
        )
      ),
      !S.bug.reports
        ? empty('Laen teadet …')
        : !r
          ? empty('Üksikasju ei ole.')
          : el(
              'section',
              { class: 'card' },
              el('h2', {}, 'Viimane teade'),
              facts([
                ['Aeg', here(r.d)],
                ['Seade', r.dev ? `${r.dev.browser}, ${r.dev.os}, ${r.dev.w} × ${r.dev.h}, ${r.dev.cores} tuuma` : ''],
                ['Väljaanne', `${r.e}, ${r.l}, ${r.b}`],
                ['Mängu olek', A ? `${A.state} ${A.mission}` : ''],
                ['Heli', A?.sound ? `${A.sound.on ? 'sees' : 'mängus välja lülitatud'}, seade: ${A.sound.state}` : ''],
                ['Lahingu aeg', A?.battle ? `${A.battle.time} s, üksusi ${A.battle.units?.join(' : ')}` : ''],
                ['Kaadreid sekundis', A?.fps],
                ['Lahingu koopia', r.files.includes('save') ? 'olemas' : '']
              ]),
              S.bug.pictures[r.n]
                ? el('img', {
                    class: 'shot',
                    alt: 'Pilt kaardist vea hetkel',
                    src: `data:image/jpeg;base64,${S.bug.pictures[r.n].replace(/[^A-Za-z0-9+/=]/g, '')}`
                  })
                : null,
              r.stack.length ? [el('h3', {}, 'Koht koodis'), el('pre', {}, r.stack.join('\n'))] : null,
              r.trail.length
                ? [
                    el('h3', {}, 'Viimased sammud'),
                    el(
                      'pre',
                      { class: 'trail' },
                      r.trail.map(x => `${String(x[0]).padStart(7)}  ${x[1].padEnd(7)} ${x[2]}${x[3] > 1 ? ` ×${x[3]}` : ''}`).join('\n')
                    )
                  ]
                : null
            )
    ];
  }
  function stats() {
    const D = S.data,
      g = S.game || gameIds()[0],
      list = [...new Set(D.months.filter(x => x[1] === g).map(x => x[0]))],
      rows = M.missions(D, g, list.includes(S.month) ? S.month : '');
    const bar = s => {
      const i = el('i');
      i.style.width = `${s.share}%`;
      return el('span', { class: 'share' }, el('span', { class: 'track' }, i), `${s.share}%`);
    };
    return [
      el(
        'div',
        { class: 'tools' },
        games(gameIds(), g),
        el(
          'select',
          {
            'aria-label': 'Kuu',
            onchange: e => {
              S.month = e.target.value;
              draw();
            }
          },
          ['', ...list].map(m => el('option', { value: m, selected: S.month === m }, m || 'Kogu aeg'))
        )
      ),
      el(
        'section',
        { class: 'card' },
        el('h2', {}, gameTag(g), ' Missioonid'),
        rows.length
          ? table(
              ['Missioon', 'Alustatud', 'Võidetud', 'Kaotatud', 'Pooleli', 'Minuteid', { t: 'Võitude osa', n: false }],
              rows.map(s => [project(g).missions?.[s.id] || s.id, s.started, s.won, s.lost, s.left, s.minutes, s.share === null ? '–' : bar(s)])
            )
          : empty('Andmeid veel ei ole. Esimesed numbrid tulevad, kui mängija vastab mängus Jah.')
      ),
      el(
        'section',
        { class: 'card' },
        el('h2', {}, gameTag(g), ' Kuud'),
        list.length
          ? table(
              ['Kuu', 'Mängijaid', 'Uusi', 'Paigaldusi', 'Mängukordi', 'Tunde'],
              D.months.filter(x => x[1] === g).map(x => [x[0], x[2], x[3], x[4], x[5], Math.round(x[9] / 6) / 10])
            )
          : empty('Andmeid veel ei ole.')
      )
    ];
  }
  function taskPage() {
    const list = M.tasks(S.data, { game: S.game, done: S.done });
    const add = e => {
      e.preventDefault();
      const f = e.target,
        q = { project: f.project.value, prio: f.prio.value, text: f.text.value.trim() };
      if (!q.text) return;
      act(ask('task', q), x => {
        S.data.tasks.push({ ...q, id: x.id, status: 'ootel', made: S.data.now, changed: S.data.now, note: '' });
        S.draft = '';
      });
    };
    const put = (t, status, text) =>
      el(
        'button',
        {
          class: 'btn small',
          onclick: () =>
            act(ask('task', { id: t.id, status }), () => {
              t.status = status;
            })
        },
        text
      );
    return [
      el(
        'form',
        { class: 'card form', onsubmit: add },
        el('h2', {}, 'Uus töö'),
        el(
          'textarea',
          {
            name: 'text',
            rows: 3,
            maxlength: 1000,
            required: true,
            'aria-label': 'Töö kirjeldus',
            placeholder: 'Mida on vaja teha?',
            oninput: e => (S.draft = e.target.value)
          },
          S.draft
        ),
        el(
          'div',
          { class: 'tools' },
          el(
            'select',
            { name: 'project', 'aria-label': 'Projekt' },
            gameIds().map(g => el('option', { value: g, selected: S.game === g }, M.GAMES[g]))
          ),
          el(
            'select',
            { name: 'prio', 'aria-label': 'Tähtsus' },
            M.PRIO.map(p => el('option', { value: p, selected: p === 'tavaline' }, p))
          ),
          el('button', { class: 'btn main' }, 'Lisa töö')
        )
      ),
      el(
        'div',
        { class: 'tools' },
        games(),
        el(
          'label',
          { class: 'check' },
          el('input', {
            type: 'checkbox',
            checked: S.done,
            onchange: e => {
              S.done = e.target.checked;
              draw();
            }
          }),
          'Näita ka tehtuid'
        )
      ),
      el(
        'section',
        { class: 'card list' },
        list.length
          ? list.map(t =>
              el(
                'div',
                { class: 'row tall' },
                chip(t.status, { töös: 'work', tehtud: 'good' }[t.status]),
                gameTag(t.project),
                el(
                  'span',
                  { class: 'grow' },
                  el('b', {}, t.text),
                  el('small', {}, [`#${t.id}`, t.prio === 'kõrge' ? 'kõrge tähtsus' : '', dayText(t.made), t.note].filter(Boolean).join(' · '))
                ),
                el('span', { class: 'right' }, t.status === 'tehtud' ? put(t, 'ootel', 'Ava uuesti') : put(t, 'tehtud', 'Tehtud'))
              )
            )
          : empty('Avatud töid ei ole.')
      )
    ];
  }
  function releasePage() {
    return gameIds().map(id => {
      const r = S.releases[id],
        p = project(id);
      return el(
        'section',
        { class: 'card' },
        el('h2', {}, gameTag(id), longName(p)),
        el('p', { class: 'dim' }, p.version ? `Veebis ja automaatses uuenduses on versioon ${p.version}.` : ''),
        r
          ? table(
              ['Väljalase', 'Päev', 'Windows', 'Android'],
              r.list.map(x => [
                el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.tag),
                dayText(x.day) + x.day.slice(0, 4),
                x.windows,
                x.android
              ])
            )
          : empty(p.files === false ? 'Allalaaditavaid faile ei ole. Veebileht uueneb ise.' : 'GitHubi andmeid ei saanud.')
      );
    });
  }

  // ---------------------------------------------------------------- the frame
  const VIEWS = {
    ylevaade: ['Ülevaade', overview],
    vead: ['Vead', () => (S.bug ? bugPage() : bugList())],
    statistika: ['Statistika', stats],
    tood: ['Tööd', taskPage],
    valjalasked: ['Väljalasked', releasePage]
  };
  let toastT = 0;
  function toast(text) {
    $('say').textContent = text;
    $('say').classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => $('say').classList.remove('on'), 4000);
  }
  // a change: first the receiver, then the page
  function act(p, done) {
    p.then(x => {
      done(x);
      draw();
    }).catch(e => toast(problem(e)));
  }
  function go(view) {
    S.view = view;
    if (view !== 'vead') S.bug = null;
    draw();
    window.scrollTo(0, 0);
  }
  function draw() {
    if (!S.data) return;
    const n = { vead: M.bugs(S.data).length, tood: M.tasks(S.data).length };
    $('nav').replaceChildren(
      ...Object.entries(VIEWS).map(([k, [name]]) =>
        el(
          'button',
          {
            class: S.view === k ? 'on' : '',
            'aria-current': S.view === k ? 'page' : null,
            onclick: () => {
              S.bug = null;
              go(k);
            }
          },
          name,
          n[k] ? el('span', { class: 'count' }, num(n[k])) : null
        )
      )
    );
    $('nav').querySelector('.on').scrollIntoView({ block: 'nearest', inline: 'nearest' }); // a phone shows four of the five names
    $('title').textContent = VIEWS[S.view][0];
    $('when').textContent = `Andmed: ${timeText(S.data.now)}`;
    $('main').replaceChildren(...VIEWS[S.view][1]().flat().filter(Boolean));
  }
  async function loadReleases() {
    await Promise.all(
      gameIds().map(async id => {
        const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(project(id).repo || '');
        if (!repo) return;
        const r = await fetch(`https://api.github.com/repos/${repo[1]}/releases?per_page=100`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(
          () => null
        );
        if (r?.ok) S.releases[id] = M.releases(await r.json());
      })
    );
    draw();
  }
  async function load() {
    S.data = await ask('all');
    $('door').hidden = true;
    $('app').hidden = false;
    draw();
    loadReleases();
  }
  $('door').addEventListener('submit', enter);
  $('reload').addEventListener('click', () =>
    load()
      .then(() => toast('Andmed on uuendatud.'))
      .catch(e => toast(problem(e)))
  );
  $('out').addEventListener('click', () => {
    ask('logout').catch(() => null);
    keep('');
    door();
  });
  // the link for a new password, opened in a tab that has the hub already
  window.addEventListener('hashchange', () => location.hash.includes('setup=') && door());
  S.token = read();
  if (S.token && !location.hash.includes('setup='))
    load().catch(e => {
      if (e.message !== 'session') {
        door();
        $('door-say').textContent = problem(e);
      }
    });
  else door();
})();
