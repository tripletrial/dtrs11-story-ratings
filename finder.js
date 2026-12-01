/* Story Finder: the 21 story cards on the left, and on the right every transcript
   from meetings 02-20 as one continuous stream, with each story boxed in place and
   its beginning, middle and end highlighted in the text. The transcripts
   (finder-data.json) load the first time this tab is opened. */
window.StoryFinder = (function () {
  'use strict';

  const STORIES = window.STORY_DATA || [];
  const PARTS = ['b', 'm', 'e'];
  const PART_NAME = {b: 'Beginning', m: 'Middle', e: 'End'};
  const motion = () => !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let cardsBuilt = false, flowBuilt = false, loading = null, active = null, pending = null;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function highlight(id) {
    active = id;
    document.querySelectorAll('.f-card').forEach((c) => c.classList.toggle('on', c.getAttribute('data-story') === id));
    document.querySelectorAll('.f-band').forEach((b) => b.classList.toggle('on', b.getAttribute('data-story') === id));
  }

  function remember(id) {
    try { history.replaceState(null, '', '#finder-' + id); } catch (e) { /* not essential */ }
  }

  function revealCard(id) {
    const card = document.getElementById('f-card-' + id);
    const col = document.getElementById('f-left');
    if (!card || !col) return;
    const behavior = motion() ? 'smooth' : 'auto';
    if (col.scrollHeight > col.clientHeight + 4) col.scrollTo({top: Math.max(0, card.offsetTop - 8), behavior});
    else card.scrollIntoView({block: 'nearest', behavior});
  }

  function goTo(id, part) {
    highlight(id);
    remember(id);
    if (!flowBuilt) { pending = {id, part}; return; }
    const mark = part ? document.getElementById('f-hl-' + id + '-' + part) : null;
    const target = mark || document.getElementById('f-band-' + id);
    if (!target) return;
    // smooth only for short hops; a long glide through the transcript feels like nothing happened
    const far = Math.abs(target.getBoundingClientRect().top) > 2500;
    target.scrollIntoView({block: mark ? 'center' : 'start', behavior: motion() && !far ? 'smooth' : 'auto'});
  }

  function buildCards() {
    const box = document.getElementById('f-cards');
    const out = [];
    let last = null;
    for (const s of STORIES) {
      if (s.meeting !== last) {
        last = s.meeting;
        const g = el('p', 'f-group');
        g.append(el('span', 'f-group-num', s.meeting), el('span', '', s.meetingTitle));
        out.push(g);
      }
      const card = el('article', 'f-card');
      card.id = 'f-card-' + s.id;
      card.setAttribute('data-story', s.id);
      card.tabIndex = 0;
      card.append(el('h3', 'f-title', s.title));

      const what = el('section', 'f-block');
      what.append(el('p', 'label', 'The story'), el('p', '', s.story));
      card.append(what);

      const arc = el('ol', 'arc f-arc');
      for (const p of PARTS) {
        const li = el('li');
        li.setAttribute('data-part', p);
        const body = el('div');
        const head = el('p', 'arc-head');
        const ref = el('button', 'f-turnref', 'turn ' + s[p + 'Turns']);
        ref.type = 'button';
        ref.setAttribute('aria-label', 'Show the ' + PART_NAME[p].toLowerCase() + ' in the transcript, turn ' + s[p + 'Turns']);
        ref.addEventListener('click', (ev) => { ev.stopPropagation(); goTo(s.id, p); });
        head.append(el('span', 'arc-name', PART_NAME[p]), document.createTextNode(' '), ref);
        body.append(head, el('p', '', s[p]));
        li.append(el('span', 'dot'), body);
        arc.append(li);
      }
      card.append(arc);

      const why = el('section', 'f-block');
      why.append(el('p', 'label', "Why it's a story"), el('p', '', s.why));
      card.append(why);

      const rate = el('a', 'f-rate', 'Rate this story →');
      rate.href = '#story-' + s.id;
      rate.addEventListener('click', (ev) => ev.stopPropagation());
      card.append(rate);

      card.addEventListener('click', () => goTo(s.id));
      card.addEventListener('keydown', (ev) => {
        if (ev.target === card && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); goTo(s.id); }
      });
      out.push(card);
    }
    box.replaceChildren(...out);
    cardsBuilt = true;
  }

  function buildFlow(data) {
    const titleOf = new Map(STORIES.map((s) => [s.id, s.title]));
    const turnsBy = new Map();
    for (const t of data.turns) {
      if (!turnsBy.has(t[0])) turnsBy.set(t[0], []);
      turnsBy.get(t[0]).push(t);
    }
    const spansBy = new Map();
    for (const h of data.highlights) {
      const key = h[2] + '-' + h[3];
      if (!spansBy.has(key)) spansBy.set(key, []);
      spansBy.get(key).push(h);
    }
    const labelled = new Set();
    const frag = document.createDocumentFragment();
    for (const m of data.meetings) {
      const sec = el('section', 'f-meeting');
      sec.id = 'f-m-' + m.key;
      const head = el('header', 'f-mhead');
      const meta = [m.date, m.place, m.turns ? m.turns + ' turns' : null, m.speakers].filter(Boolean).join(' · ');
      head.append(el('span', 'f-mnum', m.num), el('span', 'f-mtitle', m.title), el('span', 'f-mmeta', meta));
      sec.append(head);
      const rows = turnsBy.get(m.key) || [];
      if (!rows.length) {
        sec.append(el('p', 'f-novideo', 'No transcript in this folder: time-lapse video of the workshop only.'));
        frag.append(sec);
        continue;
      }
      const stories = data.stories.filter((s) => s.session === m.key);
      let current = null, box = sec;
      for (const t of rows) {
        const [sKey, i, n, ts, speaker, text] = t;
        const s = stories.find((x) => i >= x.start && i <= x.end) || null;
        if (s !== current) {
          current = s;
          if (s) {
            const band = el('div', 'f-band' + (active === s.id ? ' on' : ''));
            band.id = 'f-band-' + s.id;
            band.setAttribute('data-story', s.id);
            const bh = el('button', 'f-band-head');
            bh.type = 'button';
            bh.append(el('span', 'f-band-kicker', 'Story'), el('span', 'f-band-title', titleOf.get(s.id) || s.id));
            bh.addEventListener('click', () => { highlight(s.id); remember(s.id); revealCard(s.id); });
            band.append(bh);
            sec.append(band);
            box = band;
          } else {
            box = sec;
          }
        }
        const row = el('div', 'turn f-turn');
        const num = el('span', 't-n', String(n));
        if (ts) num.append(el('small', '', ts));
        const para = el('p', 't-x');
        const spans = (spansBy.get(sKey + '-' + i) || []).slice().sort((a, b) => a[4] - b[4]);
        let pos = 0;
        for (const h of spans) {
          const [story, part, , , from, to] = h;
          if (from > pos) para.append(document.createTextNode(text.slice(pos, from)));
          const key = story + '-' + part;
          if (!labelled.has(key)) {
            labelled.add(key);
            const tag = el('span', 'tag', PART_NAME[part]);
            tag.setAttribute('data-part', part);
            tag.id = 'f-hl-' + key;
            para.append(tag);
          }
          const mark = el('mark', 'hl', text.slice(from, to));
          mark.setAttribute('data-part', part);
          para.append(mark);
          pos = Math.max(pos, to);
        }
        if (pos < text.length) para.append(document.createTextNode(text.slice(pos)));
        row.append(num, el('span', 't-p', speaker || '—'), para);
        box.append(row);
      }
      frag.append(sec);
    }
    document.getElementById('f-flow').replaceChildren(frag);
    flowBuilt = true;
  }

  function load() {
    if (!loading) {
      loading = fetch('finder-data.json').then((res) => {
        if (!res.ok) throw new Error('the server answered ' + res.status);
        return res.json();
      });
    }
    return loading;
  }

  async function show(id) {
    if (!cardsBuilt) buildCards();
    if (id) { highlight(id); revealCard(id); }
    if (!flowBuilt) {
      if (id) pending = {id, part: null};
      try {
        const data = await load();
        if (!flowBuilt) buildFlow(data);
      } catch (err) {
        loading = null;
        const box = document.getElementById('finder-error');
        box.textContent = 'Could not load the transcripts: ' + err.message + '. Please reload the page.';
        box.hidden = false;
        const wait = document.getElementById('f-loading');
        if (wait) wait.hidden = true;
        return;
      }
      if (pending) { const p = pending; pending = null; setTimeout(() => goTo(p.id, p.part), 30); }
      return;
    }
    if (id) goTo(id);
  }

  return {show};
})();
