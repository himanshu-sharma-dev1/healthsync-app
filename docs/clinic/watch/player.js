// Plain script files keep the downloaded tour usable from file://, without a server.
(() => {
  const films = window.HealthSyncFilms;
  const byId = (id) => document.getElementById(id);
  const video = document.querySelector('video');
  const results = byId('results');
  const query = byId('search');
  const online = location.protocol !== 'file:';
  const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const make = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  const activeAt = (list, time) => list.findLastIndex((row) => row.start <= time + 0.01);
  const normal = (text) =>
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const picture = (film, thumb = false) => {
    const image = document.createElement('img');
    image.src = film.file + (thumb ? '-thumb.jpg' : '.jpg');
    image.alt = '';
    return image;
  };
  let current;
  let mode = 'chapters';
  let chapterIndex = -1;
  let lastRow;
  let pending;
  let playing = false;

  byId('open-app').hidden = !online;
  byId('copy').hidden = !online;
  for (const film of films) {
    const link = document.createElement('a');
    link.href = '#' + film.id;
    link.dataset.film = film.id;
    const label = make('span', '');
    label.append(
      make('b', film.name),
      make('small', clock(film.duration) + ' · ' + film.chapters.length + ' chapters'),
    );
    link.append(picture(film, true), label);
    link.title = film.description;
    byId('films').append(link);
  }

  function setPlaying(value) {
    playing = value;
    byId('play').hidden = value || !!video.error || (!video.ended && video.currentTime > 0);
    byId('toggle').setAttribute('aria-label', value ? 'Pause' : 'Play');
    byId('toggle')
      .querySelector('use')
      .setAttribute('href', value ? '#i-pause' : '#i-play');
  }
  function play() {
    video.play().catch(() => {
      if (video.paused) setPlaying(false);
    });
  }
  video.addEventListener('play', () => setPlaying(true));
  video.addEventListener('pause', () => setPlaying(false));
  video.addEventListener('error', () => {
    byId('error').hidden = false;
    byId('play').hidden = true;
  });
  byId('play').addEventListener('click', play);

  // Keep playback controls below the picture, clear of the on-screen captions.
  const seekBar = byId('scrub');
  const player = byId('player');
  const toggle = () => (video.paused ? play() : video.pause());
  byId('toggle').addEventListener('click', toggle);
  video.addEventListener('click', toggle);
  seekBar.addEventListener('input', () => seek(seekBar.valueAsNumber, false));
  seekBar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowLeft' ? -5 : 5;
    seek(Math.max(0, Math.min(current.duration, video.currentTime + step)), false);
  });
  byId('mute').addEventListener('click', () => {
    video.muted = !video.muted;
  });
  video.addEventListener('volumechange', () => {
    byId('mute').setAttribute('aria-label', video.muted ? 'Unmute' : 'Mute');
    byId('mute')
      .querySelector('use')
      .setAttribute('href', video.muted ? '#i-muted' : '#i-speaker');
  });
  byId('rate').addEventListener('change', (e) => {
    video.defaultPlaybackRate = video.playbackRate = Number(e.target.value);
  });
  byId('full').hidden = !document.fullscreenEnabled && !video.webkitEnterFullscreen;
  byId('full').addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) await player.requestFullscreen();
    else video.webkitEnterFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    byId('full').setAttribute(
      'aria-label',
      document.fullscreenElement ? 'Exit full screen' : 'Full screen',
    );
  });
  function address(chapter, second) {
    return '#' + current.id + '/' + chapter.id + (second == null ? '' : '/' + Math.round(second * 1000));
  }
  function highlight(time, follow = false) {
    const isChapters = mode === 'chapters';
    const index = activeAt(isChapters ? current.chapters : current.captions, time);
    const row = results.querySelector('[data-index="' + index + '"]');
    if (row === lastRow) return;
    lastRow?.removeAttribute('aria-current');
    lastRow = row;
    if (!row) return;
    row.setAttribute('aria-current', 'true');
    if (query.value || (!follow && (results.matches(':hover') || results.contains(document.activeElement))))
      return;
    const rect = row.getBoundingClientRect();
    const box = results.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom)
      results.scrollTop += rect.top - box.top - (box.height - rect.height) / 2;
  }
  function sync(time, follow = false) {
    const idx = Math.max(0, activeAt(current.chapters, time));
    byId('position').textContent = clock(time);
    seekBar.value = time;
    seekBar.setAttribute('aria-valuetext', clock(time) + ' of ' + clock(current.duration));
    if (idx !== chapterIndex) {
      chapterIndex = idx;
      const chapter = current.chapters[idx];
      byId('kicker').textContent =
        current.name + '  /  Chapter ' + (idx + 1) + ' of ' + current.chapters.length;
      byId('title').textContent = chapter.title;
      byId('what').textContent = chapter.description;
      byId('prev').disabled = idx === 0;
      byId('next').disabled = idx + 1 === current.chapters.length;
      byId('copy-result').textContent = '';
      byId('manual').hidden = true;
      document.title = chapter.title + ' · ' + current.name + ' · HealthSync';
    }
    highlight(time, follow);
  }

  function seek(time, start) {
    pending = time;
    sync(time, true);
    if (video.readyState) {
      video.currentTime = time;
      pending = undefined;
    }
    if (start) play();
  }
  video.addEventListener('loadedmetadata', () => {
    if (pending != null) seek(pending, playing);
  });
  video.addEventListener('timeupdate', () => {
    if (current && pending == null) sync(video.currentTime);
  });
  function go(chapter, second, start = true) {
    history.replaceState(null, '', address(chapter, second));
    seek(second ?? chapter.start, start);
    if (start && matchMedia('(max-width: 860px)').matches) player.scrollIntoView({ block: 'nearest' });
  }

  function showList() {
    const terms = normal(query.value).split(' ').filter(Boolean);
    const chapters = mode === 'chapters';
    const rows = chapters ? current.chapters : current.captions;
    const nodes = [];
    const lines = current.captions;
    const matches = (text) => {
      const clean = normal(text);
      return terms.every((t) => clean.includes(t));
    };
    rows.forEach((row, index) => {
      const ch = chapters ? row : current.chapters.find((c) => c.id === row.chapter);
      const info = [ch.title, ch.description, ...ch.roles].join(' ');
      const cue =
        chapters && terms.length && !matches(info)
          ? lines.find((c) => c.chapter === ch.id && matches(c.text))
          : null;
      if (chapters ? !matches(info) && !cue : !matches(row.text)) return;
      const t = cue?.start ?? row.start;
      const link = document.createElement('a');
      const second = chapters && !cue ? undefined : t;
      link.href = address(ch, second);
      link.dataset.index = String(index);
      if (chapters) link.append(make('small', String(index + 1).padStart(2, '0')));
      const title = make('span', chapters ? ch.title : row.text);
      if (chapters) title.append(make('em', cue?.text || ch.roles.join(' · ')));
      link.append(title, make('time', clock(t)));
      link.addEventListener('click', (e) => {
        if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(ch, second);
      });
      nodes.push(link);
    });
    results.classList.toggle('transcript', !chapters);
    results.replaceChildren(...nodes);
    results.scrollTop = 0;
    lastRow = undefined;
    byId('feedback').hidden = !terms.length;
    byId('feedback').textContent = nodes.length
      ? nodes.length + (nodes.length === 1 ? ' match' : ' matches')
      : 'No matches. Try a different term or video.';
    highlight(pending ?? video.currentTime, true);
  }
  for (const key of ['chapters', 'transcript']) {
    byId(key).addEventListener('click', () => {
      mode = key;
      byId('chapters').setAttribute('aria-pressed', String(key === 'chapters'));
      byId('transcript').setAttribute('aria-pressed', String(key === 'transcript'));
      showList();
    });
  }
  query.addEventListener('input', showList);
  byId('prev').addEventListener('click', () => go(current.chapters[chapterIndex - 1], undefined, playing));
  byId('next').addEventListener('click', () => go(current.chapters[chapterIndex + 1], undefined, playing));
  byId('copy').addEventListener('click', async () => {
    const href = new URL(address(current.chapters[chapterIndex]), location.href).href;
    try {
      await navigator.clipboard.writeText(href);
      byId('copy-result').textContent = 'Chapter link copied';
    } catch {
      const field = byId('manual');
      field.hidden = false;
      field.value = href;
      field.select();
      byId('copy-result').textContent = 'Copy the selected chapter link below.';
    }
  });
  function open() {
    const [filmId, slug, ms] = location.hash.slice(1).split('/');
    current = films.find((f) => f.id === filmId) || films[0];
    byId('examples').hidden = current.id !== 'tour' && current.id !== 'guide';
    byId('examples').open = false;
    byId('mute').hidden = !!current.silent;
    byId('silent').hidden = !current.silent;
    byId('samples').hidden = current.id !== 'call';
    const ch = current.chapters.find((c) => c.id === slug) || current.chapters[0];
    const sec = Number(ms) / 1000;
    const at = sec >= ch.start && sec < ch.end ? sec : ch.start;
    video.pause();
    video.src = current.file + '.mp4';
    video.poster = at === 0 ? picture(current).src : '';
    video.setAttribute('aria-label', current.name);
    document.querySelector('.stage').classList.toggle('portrait', !!current.portrait);
    video.load();
    byId('error').hidden = true;
    setPlaying(false);
    chapterIndex = -1;
    for (const a of byId('films').querySelectorAll('a')) {
      if (a.dataset.film === current.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    for (const ext of ['mp4', 'srt', 'vtt']) byId(ext).href = current.file + '.' + ext;
    byId('n').textContent = current.chapters.length;
    seekBar.max = current.duration;
    byId('duration').textContent = clock(current.duration);
    byId('rate').value = String(video.defaultPlaybackRate);
    query.value = '';
    pending = at;
    showList();
    seek(at, false);
  }
  window.addEventListener('hashchange', open);
  open();
  video.controls = false;
  player.querySelector('.controls').hidden = false;
})();
