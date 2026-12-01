/* DTRS11 Story Ratings: results view (default) and one view per story with the
   rating form. Ratings go to a Google Apps Script web app (config.js) or, while no
   endpoint is set, to this browser's storage (demo mode). */
(function () {
  'use strict';

  const STORIES = window.STORY_DATA || [];
  const BY_ID = new Map(STORIES.map((s, i) => [s.id, Object.assign(s, {order: i + 1})]));
  const DIMS = [
    {key: 'o', name: 'Openness', low: 'complete', high: 'open'},
    {key: 's', name: 'Strangeness', low: 'familiar', high: 'surprising'},
    {key: 't', name: 'Transferability', low: 'hard to build on', high: 'full of ideas'},
  ];
  const PART_NAME = {b: 'Beginning', m: 'Middle', e: 'End'};
  const ENDPOINT = ((window.STORY_RATING_CONFIG || {}).endpoint || '').trim();
  const DEMO = !ENDPOINT;
  const $ = (sel) => document.querySelector(sel);

  /* ---------- small helpers ---------- */
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private window: ignore */ } },
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function svg(tag, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    return node;
  }
  const fmt = (v) => (v == null ? '–' : v.toFixed(1));
  function raterId() {
    let id = store.get('dtrs-rater', null);
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : 'r-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      store.set('dtrs-rater', id);
    }
    return id;
  }
  const mine = () => store.get('dtrs-mine', {});

  /* ---------- storage: Google Sheet via Apps Script, or demo ---------- */
  async function fetchAll() {
    if (DEMO) {
      const rows = store.get('dtrs-demo', []);
      return {responses: rows.map(({rater, ...rest}) => rest), raters: new Set(rows.map((r) => r.rater)).size};
    }
    const res = await fetch(ENDPOINT + (ENDPOINT.includes('?') ? '&' : '?') + 'action=list&_=' + Date.now(), {cache: 'no-store'});
    if (!res.ok) throw new Error('The ratings server answered ' + res.status + '.');
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'The ratings server returned an error.');
    return data;
  }
  async function submitRating(payload) {
    if (DEMO) {
      const rows = store.get('dtrs-demo', []).filter((r) => !(r.rater === payload.rater && r.story === payload.story));
      rows.push(Object.assign({}, payload, {at: new Date().toISOString()}));
      store.set('dtrs-demo', rows);
      return {ok: true};
    }
    const res = await fetch(ENDPOINT, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(payload)});
    if (!res.ok) throw new Error('The ratings server answered ' + res.status + '.');
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'The rating was not saved.');
    return data;
  }

  /* ---------- aggregation ---------- */
  let DATA = {responses: [], raters: 0};
  let AGG = new Map();
  function aggregate() {
    AGG = new Map(STORIES.map((s) => [s.id, {n: 0, o: blank(), s: blank(), t: blank(), comments: []}]));
    function blank() { return {sum: 0, n: 0, dist: [0, 0, 0, 0, 0], mean: null}; }
    for (const r of DATA.responses || []) {
      const a = AGG.get(r.story);
      if (!a) continue;
      a.n += 1;
      for (const d of DIMS) {
        const v = Number(r[d.key]);
        if (v >= 1 && v <= 5) { a[d.key].sum += v; a[d.key].n += 1; a[d.key].dist[v - 1] += 1; }
        const c = (r['c' + d.key] || '').trim();
        if (c) a.comments.push({dim: d.key, text: c, score: v, at: r.at || ''});
      }
    }
    for (const a of AGG.values()) for (const d of DIMS) a[d.key].mean = a[d.key].n ? a[d.key].sum / a[d.key].n : null;
  }

  async function refresh() {
    try {
      DATA = await fetchAll();
      $('#load-error').hidden = true;
    } catch (err) {
      const box = $('#load-error');
      box.textContent = 'Could not load the community ratings: ' + err.message + ' Check the endpoint in config.js, then reload.';
      box.hidden = false;
    }
    aggregate();
  }

  /* ---------- results view ---------- */
  let sortKey = 'order', sortDir = 1;

  function renderTally() {
    const total = (DATA.responses || []).length;
    const rated = [...AGG.values()].filter((a) => a.n > 0).length;
    const t = $('#tally');
    t.replaceChildren(el('b', '', String(total)), document.createTextNode(total === 1 ? ' rating from ' : ' ratings from '),
      el('b', '', String(DATA.raters || 0)), document.createTextNode((DATA.raters === 1 ? ' person' : ' people') + ' · '),
      el('b', '', String(rated)), document.createTextNode(' of ' + STORIES.length + ' stories rated'));
  }

  function distBar(stat) {
    const wrap = el('div', 'dist');
    const total = stat.dist.reduce((x, y) => x + y, 0);
    if (!total) { wrap.append(el('span', 'z')); return wrap; }
    stat.dist.forEach((c, i) => {
      if (!c) return;
      const seg = el('span', 'r' + (i + 1));
      seg.style.flex = String(c);
      seg.title = c + (c === 1 ? ' rating' : ' ratings') + ' of ' + (i + 1);
      wrap.append(seg);
    });
    const parts = stat.dist.map((c, i) => c + '×' + (i + 1)).filter((x) => !x.startsWith('0×'));
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', 'Spread of ratings: ' + parts.join(', '));
    return wrap;
  }

  function renderTable() {
    const rows = STORIES.slice().sort((a, b) => {
      if (sortKey === 'order') return (a.order - b.order) * sortDir;
      const A = AGG.get(a.id), B = AGG.get(b.id);
      const va = sortKey === 'n' ? A.n : A[sortKey].mean, vb = sortKey === 'n' ? B.n : B[sortKey].mean;
      if (va == null && vb == null) return a.order - b.order;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va - vb) * sortDir || a.order - b.order;
    });
    const mineNow = mine();
    const body = $('#ratings-body');
    body.replaceChildren(...rows.map((s) => {
      const a = AGG.get(s.id);
      const tr = el('tr');
      const first = el('td');
      const link = el('a', 's-title', s.title);
      link.href = '#story-' + s.id;
      link.style.color = 'inherit';
      link.style.textDecoration = 'none';
      first.append(link, el('span', 's-meta', 'Meeting ' + s.meeting + ' · ' + s.meetingTitle));
      tr.append(first);
      for (const d of DIMS) {
        const td = el('td');
        const cell = el('div', 'cell');
        cell.append(el('span', 'mean' + (a[d.key].mean == null ? ' none' : ''), fmt(a[d.key].mean)), distBar(a[d.key]));
        td.append(cell);
        tr.append(td);
      }
      tr.append(el('td', 'count', String(a.n)));
      const act = el('td');
      const btn = el('a', 'rate-btn' + (mineNow[s.id] ? ' done' : ''), mineNow[s.id] ? 'Rated ✓' : 'Rate story');
      btn.href = '#story-' + s.id;
      act.append(btn);
      tr.append(act);
      return tr;
    }));
    document.querySelectorAll('.sort').forEach((b) => {
      const k = b.getAttribute('data-sort');
      if (k === sortKey) b.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending');
      else b.removeAttribute('aria-sort');
    });
  }

  function renderMap() {
    const wrap = $('#map-wrap'), map = $('#map'), tip = $('#map-tip');
    const pts = STORIES.map((s) => ({s, a: AGG.get(s.id)})).filter((p) => p.a.s.mean != null && p.a.t.mean != null);
    $('#map-empty').hidden = pts.length > 0;
    map.style.display = pts.length ? 'block' : 'none';
    wrap.classList.toggle('has-points', pts.length > 0);
    tip.hidden = true;
    if (!pts.length) { map.replaceChildren(); return; }
    const W = Math.max(300, wrap.clientWidth), H = Math.round(Math.min(440, Math.max(300, W * 0.56)));
    const m = {l: 52, r: 18, t: 14, b: 48};
    const x = (v) => m.l + (v - 1) / 4 * (W - m.l - m.r);
    const y = (v) => H - m.b - (v - 1) / 4 * (H - m.t - m.b);
    map.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    map.setAttribute('width', W);
    map.setAttribute('height', H);
    const g = [];
    for (let v = 1; v <= 5; v++) {
      g.push(svg('line', {class: 'grid', x1: x(v), x2: x(v), y1: y(1), y2: y(5)}));
      g.push(svg('line', {class: 'grid', x1: x(1), x2: x(5), y1: y(v), y2: y(v)}));
      g.push(svg('text', {class: 'tick', x: x(v), y: H - m.b + 18, 'text-anchor': 'middle'}, String(v)));
      g.push(svg('text', {class: 'tick', x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end'}, String(v)));
    }
    g.push(svg('line', {class: 'mid', x1: x(3), x2: x(3), y1: y(1), y2: y(5)}));
    g.push(svg('line', {class: 'mid', x1: x(1), x2: x(5), y1: y(3), y2: y(3)}));
    g.push(svg('text', {class: 'axis-label', x: (x(1) + x(5)) / 2, y: H - 8, 'text-anchor': 'middle'}, 'Strangeness: 1 familiar → 5 surprising'));
    g.push(svg('text', {class: 'axis-label', x: 0, y: 0, transform: 'translate(14 ' + (y(1) + y(5)) / 2 + ') rotate(-90)', 'text-anchor': 'middle'}, 'Transferability: 1 hard → 5 full of ideas'));
    g.push(svg('text', {class: 'quad', x: x(5) - 6, y: y(5) + 16, 'text-anchor': 'end'}, 'Strange, full of ideas'));
    g.push(svg('text', {class: 'quad', x: x(1) + 6, y: y(5) + 16}, 'Familiar, full of ideas'));
    g.push(svg('text', {class: 'quad', x: x(5) - 6, y: y(1) - 8, 'text-anchor': 'end'}, 'Strange, hard to build on'));
    g.push(svg('text', {class: 'quad', x: x(1) + 6, y: y(1) - 8}, 'Familiar, hard to build on'));

    // nudge stories that land on the same spot so each stays visible
    const seen = new Map();
    for (const p of pts) {
      const key = p.a.s.mean.toFixed(2) + '|' + p.a.t.mean.toFixed(2);
      const k = seen.get(key) || 0;
      seen.set(key, k + 1);
      const ang = k * 2.4, rad = k ? 9 + 3 * k : 0;
      p.cx = x(p.a.s.mean) + Math.cos(ang) * rad;
      p.cy = y(p.a.t.mean) + Math.sin(ang) * rad;
    }
    // label only the three stories highest on strangeness + transferability (placed after drawing, below)
    const top = pts.slice().sort((A, B) => (B.a.s.mean + B.a.t.mean) - (A.a.s.mean + A.a.t.mean)).slice(0, 3);
    const showTip = (p) => {
      tip.replaceChildren(el('strong', '', p.s.title),
        el('span', '', 'Strangeness ' + fmt(p.a.s.mean) + ' · Transferability ' + fmt(p.a.t.mean)),
        el('span', '', 'Openness ' + fmt(p.a.o.mean) + ' · ' + p.a.n + (p.a.n === 1 ? ' rating' : ' ratings')));
      tip.hidden = false;
      const left = Math.min(Math.max(0, p.cx - 140), wrap.clientWidth - tip.offsetWidth);
      const above = p.cy - tip.offsetHeight - 12;
      tip.style.left = left + 'px';
      tip.style.top = (above > 0 ? above : p.cy + 14) + 'px';
    };
    for (const p of pts) {
      const hit = svg('circle', {class: 'hit', cx: p.cx, cy: p.cy, r: 14});
      const dot = svg('circle', {class: 'pt', cx: p.cx, cy: p.cy, r: 7, tabindex: 0, role: 'link',
        'aria-label': p.s.title + ', strangeness ' + fmt(p.a.s.mean) + ', transferability ' + fmt(p.a.t.mean)});
      for (const node of [hit, dot]) {
        node.addEventListener('mouseenter', () => showTip(p));
        node.addEventListener('mouseleave', () => { tip.hidden = true; });
        node.addEventListener('click', () => { location.hash = '#story-' + p.s.id; });
      }
      dot.addEventListener('focus', () => showTip(p));
      dot.addEventListener('blur', () => { tip.hidden = true; });
      dot.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') location.hash = '#story-' + p.s.id; });
      g.push(hit, dot);
    }
    map.replaceChildren(...g);

    // Place each label right of its dot, else left; drop it if both sides would
    // overlap another label, another dot or the plot edge (the tooltip still names it).
    const placed = [];
    const overlaps = (b) => placed.some((q) => b.x < q.x + q.w && q.x < b.x + b.w && b.y < q.y + q.h && q.y < b.y + b.h)
      || pts.some((q) => q.cx > b.x - 8 && q.cx < b.x + b.w + 8 && q.cy > b.y - 6 && q.cy < b.y + b.h + 6)
      || b.x < m.l || b.x + b.w > W - m.r;
    for (const p of top) {
      const words = p.s.title.length > 34 ? p.s.title.slice(0, 32).replace(/\s+\S*$/, '') + '…' : p.s.title;
      const text = svg('text', {class: 'pt-label', x: 0, y: p.cy + 4}, words);
      map.append(text);
      const w = text.getComputedTextLength();
      const options = [{x: p.cx + 11, anchor: 'start', bx: p.cx + 11}, {x: p.cx - 11, anchor: 'end', bx: p.cx - 11 - w}];
      const fit = options.find((o) => !overlaps({x: o.bx, y: p.cy - 9, w, h: 16}));
      if (!fit) { text.remove(); continue; }
      text.setAttribute('x', fit.x);
      text.setAttribute('text-anchor', fit.anchor);
      placed.push({x: fit.bx, y: p.cy - 9, w, h: 16});
    }
  }

  function renderResults() {
    renderTally();
    renderMap();
    renderTable();
  }

  /* ---------- story view ---------- */
  let current = null;

  function buildScales() {
    document.querySelectorAll('.q').forEach((fs) => {
      const dim = fs.getAttribute('data-dim');
      const box = fs.querySelector('.scale');
      box.replaceChildren(...[1, 2, 3, 4, 5].map((v) => {
        const lab = el('label');
        const input = el('input');
        input.type = 'radio';
        input.name = dim;
        input.value = String(v);
        input.setAttribute('aria-label', v + ' of 5');
        input.addEventListener('change', updateSubmit);
        lab.append(input, el('span', '', String(v)));
        return lab;
      }));
    });
  }
  function chosen(dim) {
    const c = document.querySelector('.q[data-dim="' + dim + '"] input:checked');
    return c ? Number(c.value) : null;
  }
  function updateSubmit() {
    $('#submit').disabled = !DIMS.every((d) => chosen(d.key));
  }

  function renderPassage(s) {
    const box = $('#passage-turns');
    box.replaceChildren(...s.turns.map((t) => {
      const row = el('div', 'turn');
      const n = el('span', 't-n', String(t.n));
      if (t.t) n.append(el('small', '', t.t));
      const p = el('p', 't-x');
      for (const [text, part] of t.segs) {
        if (!part) { p.append(document.createTextNode(text)); continue; }
        const key = part.charAt(0);
        if (part.endsWith('*')) {
          const tag = el('span', 'tag', PART_NAME[key]);
          tag.setAttribute('data-part', key);
          p.append(tag);
        }
        const mark = el('mark', 'hl', text);
        mark.setAttribute('data-part', key);
        p.append(mark);
      }
      row.append(n, el('span', 't-p', t.p || '—'), p);
      return row;
    }));
  }

  function renderCommunity(s) {
    const a = AGG.get(s.id);
    $('#community-count').textContent = a.n
      ? a.n + (a.n === 1 ? ' rating so far.' : ' ratings so far.')
      : 'No ratings yet. Yours will be the first.';
    const bars = $('#community-bars');
    bars.replaceChildren(...DIMS.map((d) => {
      const row = el('div', 'bar-row');
      row.append(el('span', 'name', d.name), distBar(a[d.key]), el('span', 'mean' + (a[d.key].mean == null ? ' none' : ''), fmt(a[d.key].mean)));
      return row;
    }));
    const box = $('#community-comments');
    box.replaceChildren();
    if (!a.comments.length) return;
    const wrap = el('div', 'comments');
    for (const d of DIMS) {
      const list = a.comments.filter((c) => c.dim === d.key).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      if (!list.length) continue;
      wrap.append(el('h3', '', d.name + ' comments'));
      for (const c of list) {
        const item = el('div', 'comment');
        item.append(el('div', 'score', 'Rated ' + c.score + ' of 5'), el('div', '', c.text));
        wrap.append(item);
      }
    }
    box.append(wrap);
  }

  function nextStoryId(id) {
    const done = mine();
    const order = STORIES.map((s) => s.id);
    const start = order.indexOf(id);
    for (let k = 1; k <= order.length; k++) {
      const cand = order[(start + k) % order.length];
      if (!done[cand]) return cand;
    }
    return order[(start + 1) % order.length];
  }

  function renderStory(id) {
    const s = BY_ID.get(id);
    if (!s) { location.hash = '#results'; return; }
    current = s;
    $('#story-kicker').textContent = 'Story ' + s.order + ' of ' + STORIES.length + ' · Meeting ' + s.meeting + ', ' + s.meetingTitle + ' · ' + s.date;
    $('#story-title').textContent = s.title;
    $('#story-text').textContent = s.story;
    $('#why-text').textContent = s.why;
    for (const p of ['b', 'm', 'e']) {
      $('#' + p + '-text').textContent = s[p];
      $('#' + p + '-turns').textContent = 'turn ' + s[p + 'Turns'];
    }
    $('#passage-range').textContent = 'turns ' + s.turnRange;
    renderPassage(s);

    const form = $('#rate-form');
    form.reset();
    const prev = mine()[id];
    if (prev) {
      for (const d of DIMS) {
        const input = form.querySelector('.q[data-dim="' + d.key + '"] input[value="' + prev[d.key] + '"]');
        if (input) input.checked = true;
        form.querySelector('#c-' + d.key).value = prev['c' + d.key] || '';
      }
    }
    $('#rate-status').textContent = prev ? 'You rated this story before. Change anything and submit again to update it.' : 'Answer all three. Comments are optional.';
    $('#submit').textContent = prev ? 'Update rating' : 'Submit rating';
    $('#saved-note').hidden = true;
    $('#next-story').href = '#story-' + nextStoryId(id);
    updateSubmit();
    renderCommunity(s);
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    if (!current) return;
    const form = $('#rate-form');
    const payload = {story: current.id, rater: raterId(), website: form.querySelector('#website').value};
    for (const d of DIMS) {
      payload[d.key] = chosen(d.key);
      payload['c' + d.key] = form.querySelector('#c-' + d.key).value.trim().slice(0, 600);
    }
    if (!DIMS.every((d) => payload[d.key])) return;
    const btn = $('#submit'), note = $('#saved-note');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    note.hidden = true;
    try {
      await submitRating(payload);
      const all = mine();
      all[current.id] = {o: payload.o, s: payload.s, t: payload.t, co: payload.co, cs: payload.cs, ct: payload.ct, at: new Date().toISOString()};
      store.set('dtrs-mine', all);
      await refresh();
      renderCommunity(current);
      note.className = 'saved';
      note.textContent = 'Saved. Thank you. You can change your rating any time.';
      $('#rate-status').textContent = 'You rated this story before. Change anything and submit again to update it.';
      $('#next-story').href = '#story-' + nextStoryId(current.id);
      btn.textContent = 'Update rating';
    } catch (err) {
      note.className = 'saved err';
      note.textContent = 'Not saved: ' + err.message + ' Please try again.';
      btn.textContent = mine()[current.id] ? 'Update rating' : 'Submit rating';
    }
    note.hidden = false;
    updateSubmit();
  }

  /* ---------- routing ---------- */
  function route() {
    const h = location.hash.replace(/^#/, '');
    const storyView = h.startsWith('story-');
    const finderView = h === 'finder' || h.startsWith('finder-');
    $('#view-results').hidden = storyView || finderView;
    $('#view-story').hidden = !storyView;
    $('#view-finder').hidden = !finderView;
    document.querySelectorAll('.tabs a').forEach((a) => {
      const on = a.getAttribute('data-tab') === (finderView ? 'finder' : 'ratings');
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (finderView) {
      const target = h.startsWith('finder-') ? h.slice(7) : null;
      if (!target) window.scrollTo(0, 0);
      if (window.StoryFinder) window.StoryFinder.show(target);
      return;
    }
    if (storyView) renderStory(h.slice(6));
    else renderResults();
    window.scrollTo(0, 0);
  }

  /* ---------- start ---------- */
  $('#demo-note').hidden = !DEMO;
  buildScales();
  $('#rate-form').addEventListener('submit', onSubmit);
  document.querySelectorAll('.sort').forEach((b) => b.addEventListener('click', () => {
    const k = b.getAttribute('data-sort');
    if (sortKey === k) sortDir = -sortDir;
    else { sortKey = k; sortDir = k === 'order' ? 1 : -1; }
    renderTable();
  }));
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (!$('#view-results').hidden) renderMap(); }, 120);
  });
  window.addEventListener('hashchange', () => {
    route();
    // switch views at once; bring the results up to date when the sheet answers
    if (!$('#view-results').hidden) refresh().then(() => { if (!$('#view-results').hidden) renderResults(); });
  });
  aggregate();
  route();
  refresh().then(() => {
    // fill in the community numbers without resetting a form someone has started
    if (!$('#view-story').hidden && current) renderCommunity(current);
    else if (!$('#view-results').hidden) renderResults();
  });
})();
