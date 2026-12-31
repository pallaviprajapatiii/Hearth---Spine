/* Suggestions, covers and descriptions from Open Library (openlibrary.org).
   Load this after the app's main <script>. */
(() => {
  const coverUrl = (id, size) => `https://covers.openlibrary.org/b/id/${Number(id)}-${size}.jpg`;
  const getJSON = async (url, signal) => { const r = await fetch(url, { signal }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const SEARCH = 'https://openlibrary.org/search.json?fields=key,title,author_name,cover_i,number_of_pages_median,subject';

  /* ---- finding covers for books that don't have one, one request at a time ---- */
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem('hs-covers')) || {}; } catch (e) {}
  let queue = Promise.resolve();
  const pending = {};
  function lookup(title, author) {
    const id = title + '|' + author;
    if (cache[id]) return Promise.resolve(cache[id]);
    return pending[id] || (pending[id] = queue = queue.then(async () => {
      try {
        const data = await getJSON(`${SEARCH}&limit=5&title=${encodeURIComponent(title)}` +
          (author === 'Unknown author' ? '' : `&author=${encodeURIComponent(author)}`));
        const d = data.docs.find(x => x.cover_i) || data.docs[0];
        const found = d ? { cover: d.cover_i || 0, key: d.key } : { cover: 0, key: '' };
        cache[id] = found;
        try { localStorage.setItem('hs-covers', JSON.stringify(cache)); } catch (e) {}
        await new Promise(r => setTimeout(r, 1000)); // be polite to the free service
        return found;
      } catch (e) { delete pending[id]; return { cover: 0, key: '' }; }
    }));
  }
  async function showCover(el, title, author, known) {
    const id = known || (await lookup(title, author)).cover;
    if (!id || !el.isConnected) return;
    el.outerHTML = `<img class="cover" src="${coverUrl(id, 'M')}" alt="" style="padding:0;object-fit:cover">`;
  }

  async function description(key) {
    if (!key) return '';
    try {
      const w = await getJSON(`https://openlibrary.org${key}.json`);
      const d = typeof w.description === 'string' ? w.description : w.description?.value;
      return (d || '').split('----')[0].trim();
    } catch (e) { return ''; }
  }

  function guessGenre(subjects) {
    const text = (subjects || []).join(' ').toLowerCase();
    const rules = [['Science fiction', /science fiction/], ['Fantasy', /fantasy|magic/], ['Mystery', /myster|detective/], ['Horror', /horror/],
      ['Romance', /romance|love stories/], ['Poetry', /poetry|poems/], ['Adventure', /adventure/], ['Non-fiction', /nonfiction|non-fiction|biograph|self-help|history/], ['Classic', /classic/]];
    return rules.find(r => r[1].test(text))?.[0] || 'Other';
  }

  /* ---- 1. suggestions while you type in "Add a book" ---- */
  const plainAdd = openAdd;
  openAdd = function () {
    plainAdd();
    const input = $('#nT');
    input.autocomplete = 'off';
    input.placeholder = 'Start typing a book name';
    input.closest('label').style.gridColumn = '1 / -1';
    input.closest('label').insertAdjacentHTML('afterend', '<div id="sug" style="grid-column:1/-1" hidden></div>');
    const list = $('#sug');
    let docs = [], chosen = null, at = -1, timer, ctrl;

    const close = () => { list.hidden = true; at = -1; };
    function pick(i) {
      chosen = docs[i];
      input.value = chosen.title;
      $('#nA').value = chosen.author_name?.[0] || '';
      $('#nG').value = chosen.genre || guessGenre(chosen.subject);
      if (chosen.number_of_pages_median) $('#nP').value = chosen.number_of_pages_median;
      close();
    }
    // books built into the app: these show from the very first letter, with no waiting
    const local = q => CATALOG.filter(c => (' ' + c[0] + ' ' + c[1]).toLowerCase().includes(' ' + q.toLowerCase()))
      .slice(0, 6).map(c => ({ title: c[0], author_name: [c[1]], number_of_pages_median: c[2], genre: c[3] }));
    function show(found) {
      docs = found;
      at = -1;
      list.hidden = false;
      if (!docs.length) { list.textContent = 'No matches. You can type the details yourself.'; return; }
      list.innerHTML = docs.map((d, i) => `<button type="button" data-s="${i}" style="display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-bottom:4px">
        ${d.cover_i ? `<img src="${coverUrl(d.cover_i, 'S')}" alt="" style="width:30px;height:44px;object-fit:cover">` : '<span style="width:30px;height:44px;background:#0005"></span>'}
        <span><b>${esc(d.title)}</b><br><small>${esc(d.author_name?.[0] || 'Unknown author')}</small></span></button>`).join('');
      list.querySelectorAll('[data-s]').forEach(b => b.onclick = () => pick(+b.dataset.s));
    }
    async function suggest(q) {
      ctrl?.abort();
      ctrl = new AbortController();
      if (!local(q).length) { list.hidden = false; list.textContent = 'Searching…'; }
      try {
        const words = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
        const get = text => getJSON(`${SEARCH}&limit=6&sort=readinglog&q=${encodeURIComponent(text)}`, ctrl.signal);
        let data = await get(`title:(${words}*)`); // * matches a half-typed word
        if (!data.docs.length) data = await get(words);
        const seen = new Set(data.docs.map(d => d.title.toLowerCase()));
        show([...data.docs, ...local(q).filter(d => !seen.has(d.title.toLowerCase()))].slice(0, 6));
      } catch (e) {
        if (e.name !== 'AbortError') list.textContent = 'Could not reach Open Library. Check your internet.';
      }
    }
    input.addEventListener('input', () => {
      chosen = null;
      clearTimeout(timer);
      ctrl?.abort();
      const q = input.value.trim();
      if (!q) return close();
      const quick = local(q);
      quick.length ? show(quick) : close();
      if (q.length >= 3) timer = setTimeout(() => suggest(q), 200);
    });
    input.addEventListener('keydown', e => {
      const items = list.querySelectorAll('[data-s]');
      if (list.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach((b, i) => b.classList.toggle('on', i === at));
      } else if (e.key === 'Enter') { e.preventDefault(); pick(Math.max(at, 0)); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });

    const plainGo = $('#nGo').onclick;
    $('#nGo').onclick = () => {
      clearTimeout(timer);
      ctrl?.abort();
      const before = S.books.length, d = chosen;
      plainGo();
      if (!d?.key || S.books.length === before) return;
      const b = S.books[S.books.length - 1];
      b.coverId = d.cover_i || 0;
      description(d.key).then(text => { b.description = text; save(); });
      save();
    };
  };
  $('#addBtn').onclick = openAdd;

  /* ---- 2. cover and description in the book popup ---- */
  const plainOpen = openBook;
  openBook = function (id) {
    plainOpen(id);
    const b = book(id);
    if (!b) return;
    dlg.querySelector('.head').insertAdjacentHTML('afterend', '<div id="info" style="display:flex;gap:14px;margin-bottom:12px"></div>');
    const box = $('#info');
    (async () => {
      if (!b.coverId || !b.description) {
        const found = await lookup(b.title, b.author);
        b.coverId = b.coverId || found.cover;
        b.description = b.description || await description(found.key);
        save();
      }
      box.innerHTML = `${b.coverId ? `<img src="${coverUrl(b.coverId, 'M')}" alt="Cover" style="width:100px;align-self:flex-start;border-radius:6px">` : ''}
        <div style="max-height:150px;overflow:auto">${esc(b.description || '')}</div>`;
    })();
  };

  /* ---- 3. covers in My library, and the Discover page ---- */
  const plainLibrary = renderLibrary;
  renderLibrary = function () {
    plainLibrary();
    document.querySelectorAll('#library [data-book]').forEach(btn => {
      const b = book(btn.dataset.book);
      if (b) showCover(btn.closest('.card').querySelector('.cover'), b.title, b.author, b.coverId);
    });
  };
  const SUBJECT = { 'Classic': 'classics', 'Fantasy': 'fantasy', 'Mystery': 'mystery', 'Romance': 'romance',
    'Science fiction': 'science fiction', 'Adventure': 'adventure', 'Horror': 'horror', 'Non-fiction': 'nonfiction', 'Poetry': 'poetry' };
  let choice = 'For you';
  let feed = null; // { sources, items, seen, busy, done, note }

  // the authors and genres of books you have read or are reading, favourites first
  function taste() {
    const authors = {}, genres = {};
    S.books.filter(b => b.status !== 'tbr' && !(b.rating && b.rating < 3)).forEach(b => {
      const weight = b.rating || 3;
      if (b.author !== 'Unknown author') authors[b.author] = (authors[b.author] || 0) + weight;
      if (SUBJECT[b.genre]) genres[b.genre] = (genres[b.genre] || 0) + weight;
    });
    const top = (o, n) => Object.keys(o).sort((a, b) => o[b] - o[a]).slice(0, n);
    return { authors: top(authors, 3), genres: top(genres, 3) };
  }
  function newFeed() {
    let sources, note = 'Most popular first.';
    if (choice !== 'For you') sources = [{ q: `subject:"${SUBJECT[choice]}"`, why: '' }];
    else {
      const t = taste();
      sources = [
        ...t.genres.map(g => ({ q: `subject:"${SUBJECT[g]}"`, why: `Because you read ${g.toLowerCase()}` })),
        ...t.authors.map(a => ({ q: `author:"${a.replace(/"/g, '')}"`, why: `More by ${a}` }))];
      if (sources.length) note = 'Picked from the authors and genres you have read.';
      else { sources = [{ q: 'subject:"fiction"', why: '' }]; note = 'Read or start a book and this list will follow your taste. For now, here are popular ones.'; }
    }
    sources.forEach(x => { x.page = 1; x.done = false; });
    feed = { sources, note, items: [], seen: new Set(), busy: false, done: false, error: false };
  }

  const card = (d, i) => {
    const mine = S.books.some(b => b.title.toLowerCase() === d.title.toLowerCase());
    return `<div class="card">${d.cover_i
      ? `<img class="cover" loading="lazy" src="${coverUrl(d.cover_i, 'M')}" alt="" style="padding:0;object-fit:cover">`
      : `<div class="cover" style="background:${COLORS[i % COLORS.length]}">${esc(d.title)}</div>`}
      <div class="grow"><div class="t">${esc(d.title)}</div><div class="sample">${esc(d.author_name?.[0] || 'Unknown author')}</div>
      ${d.why ? `<div class="sample">${esc(d.why)}</div>` : ''}
      <div class="row">${mine ? '<span class="sample">On your shelf</span>'
        : `<button data-shelf="tbr" data-i="${i}">Want to read</button><button data-shelf="reading" data-i="${i}">Start reading</button>`}</div></div></div>`;
  };
  function status() {
    const el = $('#dStatus');
    if (!el) return;
    el.textContent = feed.busy ? 'Finding more books…' : feed.error ? 'Could not reach Open Library. Check your internet.'
      : feed.done ? 'That is everything for this list.' : '';
    $('#dMore').hidden = feed.busy || feed.done;
  }
  async function loadMore() {
    const f = feed;
    if (!f || f.busy || f.done || S.view !== 'discover') return;
    f.busy = true; f.error = false; status();
    try {
      // ask each source for its next page, then mix the answers together
      const pages = await Promise.all(f.sources.filter(x => !x.done).slice(0, 3).map(async x => {
        const data = await getJSON(`${SEARCH}&sort=readinglog&limit=12&page=${x.page}&q=${encodeURIComponent(x.q)}`);
        x.page++;
        if (data.docs.length < 12) x.done = true;
        return data.docs.map(d => ({ ...d, why: x.why }));
      }));
      const fresh = [];
      for (let i = 0; i < 12; i++) for (const list of pages) {
        const d = list[i];
        if (!d) continue;
        const key = d.title.toLowerCase();
        if (f.seen.has(key) || S.books.some(b => b.title.toLowerCase() === key)) continue;
        f.seen.add(key); fresh.push(d);
      }
      const start = f.items.length;
      f.items.push(...fresh);
      f.done = f.sources.every(x => x.done);
      if (f === feed) $('#dGrid')?.insertAdjacentHTML('beforeend', fresh.map((d, i) => card(d, start + i)).join(''));
    } catch (e) {
      f.error = true;
      if (!f.items.length) { // offline: fall back to the built-in classics
        f.items = CATALOG.filter(c => choice === 'For you' || c[3] === choice)
          .map(c => ({ title: c[0], author_name: [c[1]], number_of_pages_median: c[2], genre: c[3] }));
        if (f === feed) $('#dGrid').innerHTML = f.items.map(card).join('');
      }
    }
    await new Promise(r => setTimeout(r, 1000)); // be polite to the free service
    f.busy = false;
    if (f !== feed) return loadMore();
    status();
    if (!f.error && nearBottom()) loadMore();
  }
  const nearBottom = () => { const el = $('#dEnd'); return !!el && el.offsetParent && el.getBoundingClientRect().top < innerHeight + 600; };

  renderDiscover = function () {
    if (!feed) newFeed();
    $('#discover').innerHTML = `<h2>Discover</h2>
      <div class="row" style="margin-bottom:10px">${['For you', ...Object.keys(SUBJECT)].map(g =>
        `<button data-g="${g}" class="${g === choice ? 'on' : ''}" aria-pressed="${g === choice}">${g}</button>`).join('')}</div>
      <p class="sample">${esc(feed.note)}</p>
      <div class="grid" id="dGrid">${feed.items.map(card).join('')}</div>
      <div id="dEnd" style="text-align:center;padding:18px"><p class="sample" id="dStatus"></p><button id="dMore">Load more</button></div>`;
    document.querySelectorAll('#discover [data-g]').forEach(b => b.onclick = () => {
      choice = b.dataset.g; newFeed(); renderDiscover();
    });
    $('#dMore').onclick = loadMore;
    status();
    if (!feed.items.length) loadMore();
  };
  $('#discover').addEventListener('click', e => {
    const btn = e.target.closest('[data-shelf]');
    if (!btn) return;
    const d = feed.items[btn.dataset.i];
    addBook([d.title, d.author_name?.[0] || 'Unknown author', d.number_of_pages_median || 300,
      d.genre || (choice !== 'For you' ? choice : guessGenre(d.subject)), COLORS[Math.random() * COLORS.length | 0]], btn.dataset.shelf);
    const b = S.books[S.books.length - 1];
    b.coverId = d.cover_i || 0;
    if (d.key) description(d.key).then(text => { b.description = text; save(); });
    save();
  });
  // opening the tab again refreshes the recommendations
  document.addEventListener('click', e => { if (e.target.closest('[data-view="discover"]') && S.view !== 'discover') feed = null; }, true);
  addEventListener('scroll', () => { if (feed && !feed.error && nearBottom()) loadMore(); }, { passive: true });

  /* ---- 4. bookshelf spines that match the cover ----
     Only front covers are available, so the spine takes the cover's main colour.
     If the browser may not read the image's colours, the spine shows the cover's left edge instead. */
  function mainColour(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onerror = reject;
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = 24; c.height = 36;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 24, 36);
          const px = ctx.getImageData(0, 0, 24, 36).data, groups = {};
          for (let i = 0; i < px.length; i += 4) {
            const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            // strong colours count for much more than white, black and grey
            const sat = max ? (max - min) / max : 0;
            const weight = min > 225 || max < 35 ? .15 : .25 + 4 * sat * sat * (max / 255);
            const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
            const gr = groups[k] || (groups[k] = [0, 0, 0, 0, 0]);
            gr[0] += weight; gr[1] += r; gr[2] += g; gr[3] += b; gr[4]++;
          }
          const best = Object.values(groups).sort((a, b) => b[0] - a[0])[0];
          resolve('#' + [1, 2, 3].map(i => Math.round(best[i] / best[4]).toString(16).padStart(2, '0')).join(''));
        } catch (e) { reject(e); }
      };
      img.src = src;
    });
  }
  const busy = new Set();
  let redraw;
  async function matchSpine(b) {
    if (b.matched === 2 || busy.has(b.id)) return;
    busy.add(b.id);
    const id = b.coverId || (await lookup(b.title, b.author)).cover;
    if (id) {
      b.coverId = id;
      try { b.color = await mainColour(coverUrl(id, 'S') + '?default=false'); b.art = false; }
      catch (e) { b.art = true; }
      b.matched = 2; // done once, so a colour you pick yourself later is kept
      save();
      clearTimeout(redraw);
      redraw = setTimeout(() => { if (S.view === 'room' && !dlg.open) buildScene(); }, 150);
    }
  }
  // keep your books bright against the dim, warm room
  document.head.insertAdjacentHTML('beforeend', '<style>.book .pop{filter:saturate(1.3) brightness(1.18)}</style>');
  const plainScene = buildScene;
  buildScene = function () {
    plainScene();
    if (!svg.querySelector('#softShade')) svg.querySelector('defs').insertAdjacentHTML('beforeend',
      `<linearGradient id="softShade"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".25" stop-color="#fff" stop-opacity=".16"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>`);
    svg.querySelectorAll('.book [fill="url(#spineShade)"]').forEach(r => r.setAttribute('fill', 'url(#softShade)'));
    layout.forEach(({ b, x, y, w, h }) => {
      if (!b.art || !b.coverId) return;
      const label = svg.querySelector(`.book[data-id="${b.id}"] .pop > g`);
      if (!label) return;
      label.insertAdjacentHTML('beforebegin', `<image href="${coverUrl(b.coverId, 'M')}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMinYMid slice"/>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#softShade)"/>
        <rect x="${x + 4}" y="${y + 3}" width="${w - 8}" height="${h - 6}" rx="2" fill="#000" opacity=".28"/>`);
      label.setAttribute('fill', '#fff4d6');
      label.setAttribute('style', 'paint-order:stroke;stroke:#000;stroke-width:2.5px;stroke-linejoin:round');
    });
    setTimeout(() => S.books.forEach(matchSpine), 0);
  };
  if (S.view === 'room') buildScene();

  if (S.view === 'library') renderLibrary();
  if (S.view === 'discover') renderDiscover();
})();
