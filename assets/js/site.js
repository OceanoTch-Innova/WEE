/* OceanoTech Innova — comportamiento del sitio comercial.
   Sin dependencias ni rastreadores: los eventos se publican en window.dataLayer
   y como CustomEvent "ot:event" para conectarlos después a la herramienta que se elija. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';

  /* ---------- Analítica (estructura de eventos) ---------- */
  window.dataLayer = window.dataLayer || [];
  function track(name, props) {
    const payload = Object.assign({ event: name, ts: Date.now() }, props || {});
    window.dataLayer.push(payload);
    document.dispatchEvent(new CustomEvent('ot:event', { detail: payload }));
  }
  window.OT = { track };

  /* ---------- Tema ---------- */
  const toggle = $('#themeToggle');
  toggle.addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.getAttribute('data-theme') === 'dark';
    root.setAttribute('data-theme', dark ? 'light' : 'dark');
    toggle.textContent = dark ? 'Modo noche' : 'Modo día';
  });

  /* ---------- Cabecera y menú móvil ---------- */
  const nav = $('#nav'), menuBtn = $('#menuBtn'), scenesEl = $('#inicio');
  function updateNav() {
    const heroEnd = scenesEl.offsetTop + scenesEl.offsetHeight - 120;
    nav.classList.toggle('is-solid', window.scrollY > heroEnd);
    // El snap obligatorio solo rige dentro de la portada; el resto de la página se desplaza libremente.
    document.documentElement.classList.toggle('snap-on', window.scrollY < scenesEl.offsetHeight - 2);
  }
  menuBtn.addEventListener('click', () => {
    const open = nav.classList.toggle('menu-open');
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? 'Cerrar' : 'Menú';
  });
  $$('#navLinks a').forEach(a => a.addEventListener('click', () => {
    nav.classList.remove('menu-open'); menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.textContent = 'Menú';
  }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') nav.classList.remove('menu-open'); });

  /* ---------- Escenas del hero ---------- */
  const scenes = $$('.scene'), dots = $$('#sceneProgress button'), progress = $('#sceneProgress');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) {
        const i = scenes.indexOf(e.target);
        scenes.forEach((s, k) => s.classList.toggle('is-active', k === i));
        dots.forEach((d, k) => d.setAttribute('aria-current', String(k === i)));
      }
    }), { threshold: 0.55 });
    scenes.forEach(s => io.observe(s));
    new IntersectionObserver(es => es.forEach(e => progress.classList.toggle('is-hidden', !e.isIntersecting)),
      { threshold: 0.2 }).observe(scenesEl);
  } else scenes.forEach(s => s.classList.add('is-active'));
  dots.forEach(d => d.addEventListener('click', () => scenes[+d.dataset.go].scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })));

  // Parallax moderado (apagado con prefers-reduced-motion y en pantallas pequeñas)
  let ticking = false;
  function parallax() {
    ticking = false;
    if (reduced || window.innerWidth < 700) return;
    const vh = window.innerHeight;
    scenes.forEach(s => {
      const r = s.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const p = (r.top + r.height / 2 - vh / 2) / vh;
      s.style.setProperty('--py', (p * -28).toFixed(1) + 'px');
    });
  }
  function onScroll() { updateNav(); if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ---------- Reveal ---------- */
  if (!reduced && 'IntersectionObserver' in window) {
    const rio = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('is-visible'); rio.unobserve(e.target); }
    }), { threshold: 0.1 });
    $$('.reveal').forEach(el => rio.observe(el));
  } else $$('.reveal').forEach(el => el.classList.add('is-visible'));

  /* ---------- Sección actual en el menú ---------- */
  const secLinks = {};
  $$('#navLinks a.nl').forEach(a => { secLinks[a.getAttribute('href').slice(1)] = a; });
  const map = { inicio: 'inicio', desafio: 'soluciones', perspectiva: 'soluciones', soluciones: 'soluciones', bluetwins: 'bluetwins', tecnologia: 'tecnologia', colaboracion: 'empresa', empresa: 'empresa', contacto: 'contacto' };
  if ('IntersectionObserver' in window) {
    const cio = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      const key = map[e.target.id];
      Object.entries(secLinks).forEach(([k, a]) => a.classList.toggle('is-current', k === key));
    }), { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(id => { const el = document.getElementById(id); if (el) cio.observe(el); });

    // Visita a la sección BlueTwins
    const bt = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { track('bluetwins_view'); bt.disconnect(); }
    }), { threshold: 0.25 });
    bt.observe($('#bluetwins'));
  }

  /* ---------- CTAs y motivo preseleccionado ---------- */
  const motivo = $('#f-motivo');
  function applyMotivo() {
    $('#cond-integracion').classList.toggle('is-on', motivo.value === 'integracion');
  }
  motivo.addEventListener('change', () => { applyMotivo(); track('audience_select', { motivo: motivo.value }); });
  document.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    if (a.dataset.motivo) {
      motivo.value = a.dataset.motivo; applyMotivo();
      track(a.dataset.track === 'colaboracion' ? 'collab_click' : 'audience_select', { motivo: a.dataset.motivo });
    } else if (a.dataset.cta === 'reunion') {
      track('cta_meeting_click', { where: a.dataset.where || '' });
    } else if (a.dataset.track) {
      track(a.dataset.track);
    }
  });

  /* ---------- Demostración batimétrica (datos sintéticos) ---------- */
  const svg = $('#demoSvg');
  const el = (n, a) => { const x = document.createElementNS(NS, n); for (const k in a) x.setAttribute(k, a[k]); return x; };
  const Y0 = 90, PPM = 8;                       // superficie y píxeles por metro
  const zToY = z => Y0 + z * PPM;
  const seabed = [[0, 330], [110, 345], [230, 372], [350, 396], [480, 404], [610, 398], [730, 420], [850, 452], [960, 470]];
  function seaY(x) {
    for (let i = 1; i < seabed.length; i++) if (x <= seabed[i][0]) {
      const [x0, y0] = seabed[i - 1], [x1, y1] = seabed[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return seabed[seabed.length - 1][1];
  }
  const sig = x => 1 / (1 + Math.exp(-x));
  const SC = {
    ref:   { do: [8.6, 2.0, 22, 6], t: [12.5, 10.5, 15, 6], u: [18, 30] },
    strat: { do: [8.2, 4.8, 14, 4], t: [14.5, 9.8, 10, 3],  u: [12, 20] },
    mix:   { do: [8.8, 0.8, 30, 8], t: [11.8, 11.0, 25, 10], u: [26, 40] }
  };
  const f = {
    do: (z, s) => { const [b, d, zc, w] = SC[s].do; return b - d * sig((z - zc) / w); },
    t:  (z, s) => { const [a, b, zt, w] = SC[s].t; return a - (a - b) * sig((z - zt) / w); },
    u:  (z, s) => { const [u0, zs] = SC[s].u; return u0 * Math.exp(-z / zs) + 3; }
  };
  const mix = (c1, c2, k) => c1.map((v, i) => Math.round(v + (c2[i] - v) * k));
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const st = { scenario: 'ref', layers: { do: true, temp: false, cur: true, bio: true }, depth: 10 };

  function buildStatic() {
    const d = 'M' + seabed.map(p => p.join(' ')).join(' L') + ' L960 540 L0 540 Z';
    $('#seabed').setAttribute('d', d);
    $('#clipPath').setAttribute('d', 'M0 90 H960 V' + seabed[seabed.length - 1][1] + ' L' + seabed.slice().reverse().map(p => p.join(' ')).join(' L') + ' Z');
    // curvas de nivel batimétricas
    const sb = $('#seabedLines');
    [14, 28, 42].forEach((dy, i) => {
      sb.appendChild(el('path', { d: 'M' + seabed.map(p => `${p[0]} ${p[1] + dy + i * 6}`).join(' L') }));
    });
    const ct = $('#contours');
    for (let z = 10; z <= 50; z += 10) ct.appendChild(el('line', { x1: 0, x2: 960, y1: zToY(z), y2: zToY(z) }));
    const ax = $('#axis');
    for (let z = 0; z <= 40; z += 10) {
      const t = el('text', { x: 8, y: zToY(z) + (z ? 14 : 24) }); t.textContent = z + ' m'; ax.appendChild(t);
    }
    // anclajes
    const an = $('#anchors');
    [[170, seaY(170)], [800, seaY(800)]].forEach(([x, y]) => an.appendChild(el('path', { d: `M${x - 7} ${y} h14 l-7 -10 z` })));
    $('#m1').setAttribute('x2', 170); $('#m1').setAttribute('y2', seaY(170) - 8);
    $('#m1').setAttribute('y1', 92);
    $('#m2').setAttribute('x2', 800); $('#m2').setAttribute('y2', seaY(800) - 8);
    // peces (biomasa representada)
    const fg = $('#fish');
    for (let i = 0; i < 46; i++) {
      const g = el('ellipse', { rx: 4.2, ry: 1.7, opacity: .8 });
      g._p = { x: 385 + Math.random() * 190, y: 100 + Math.random() * 140, vx: (Math.random() - .5) * .5, vy: (Math.random() - .5) * .2 };
      fg.appendChild(g);
    }
  }

  function buildWave(t) {
    let d = 'M0 ' + Y0;
    for (let x = 0; x <= 960; x += 20) d += ` L${x} ${(Y0 + Math.sin(x / 55 + t) * 2.2).toFixed(1)}`;
    $('#wave').setAttribute('d', d);
  }

  function buildLayers() {
    const s = st.scenario, g = $('#gVar');
    while (g.firstChild) g.removeChild(g.firstChild);
    const varLayer = $('#varLayer');
    if (st.layers.do || st.layers.temp) {
      const useDo = st.layers.do;      // si ambas están activas se prioriza oxígeno disuelto
      for (let i = 0; i <= 12; i++) {
        const z = (i / 12) * 50;
        let c;
        if (useDo) { const v = f.do(z, s); c = mix([196, 103, 74], [15, 140, 130], Math.min(1, Math.max(0, (v - 3.5) / 5.2))); }
        else { const v = f.t(z, s); c = mix([59, 130, 196], [224, 140, 90], Math.min(1, Math.max(0, (v - 9.5) / 5.5))); }
        g.appendChild(el('stop', { offset: (i / 12).toFixed(3), 'stop-color': rgb(c) }));
      }
      varLayer.style.display = '';
    } else varLayer.style.display = 'none';

    // corrientes
    const cg = $('#currents');
    while (cg.firstChild) cg.removeChild(cg.firstChild);
    if (st.layers.cur) {
      [4, 12, 22, 32].forEach((z, k) => {
        const u = f.u(z, s), len = 20 + u * 3.2, y = zToY(z) + 6, x0 = 90 + k * 12;
        const p = el('path', { d: `M${x0} ${y} h${len}` });
        p.style.strokeDasharray = '6 5';
        if (!reduced) p.style.animation = 'dashmove 1.4s linear infinite';
        cg.appendChild(p);
        const q = el('path', { d: `M${850 - len} ${y + 14} h${len}` });
        q.style.strokeDasharray = '6 5';
        if (!reduced) q.style.animation = 'dashmove 1.4s linear infinite';
        cg.appendChild(q);
      });
    }
    $('#fish').style.display = st.layers.bio ? '' : 'none';
    updateProbe();
  }

  function updateProbe() {
    const z = st.depth, y = zToY(z), s = st.scenario;
    $('#probeLine').setAttribute('y1', y); $('#probeLine').setAttribute('y2', y);
    $('#probeTag').setAttribute('y', y - 9); $('#probeTxt').setAttribute('y', y + 4);
    $('#probeTxt').textContent = 'z = ' + z + ' m';
    $('#depthOut').textContent = z + ' m';
    $('#rDo').textContent = f.do(z, s).toFixed(1);
    $('#rT').textContent = f.t(z, s).toFixed(1);
    $('#rU').textContent = f.u(z, s).toFixed(0);
  }

  if (svg) {
    buildStatic(); buildLayers(); buildWave(0);
    $$('.chip[data-layer]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.layer, on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on)); st.layers[k] = on;
      // oxígeno y temperatura se muestran como capas alternativas de color
      if (on && (k === 'do' || k === 'temp')) {
        const other = k === 'do' ? 'temp' : 'do';
        st.layers[other] = false;
        $(`.chip[data-layer="${other}"]`).setAttribute('aria-pressed', 'false');
      }
      buildLayers();
    }));
    $('#scenario').addEventListener('change', e => { st.scenario = e.target.value; buildLayers(); });
    $('#depth').addEventListener('input', e => { st.depth = +e.target.value; updateProbe(); });

    // animación solo mientras la demo es visible
    let visible = false, raf = 0, t0 = 0;
    const fishEls = $$('#fish ellipse');
    function frame(t) {
      raf = 0; if (!visible) return;
      buildWave(t / 900);
      if (st.layers.bio) fishEls.forEach(g => {
        const p = g._p;
        p.x += p.vx; p.y += p.vy;
        if (p.x < 380 || p.x > 580) p.vx *= -1;
        if (p.y < 98 || p.y > 242) p.vy *= -1;
        if (Math.random() < .01) p.vy = (Math.random() - .5) * .3;
        g.setAttribute('cx', p.x.toFixed(1)); g.setAttribute('cy', p.y.toFixed(1));
      });
      raf = requestAnimationFrame(frame);
    }
    // posiciones iniciales
    fishEls.forEach(g => { g.setAttribute('cx', g._p.x); g.setAttribute('cy', g._p.y); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => es.forEach(e => {
        visible = e.isIntersecting;
        if (visible && !reduced && !raf) raf = requestAnimationFrame(frame);
      }), { threshold: 0.1 }).observe($('.demo-stage'));
    }
  }

  /* ---------- Prototipo completo bajo demanda ---------- */
  const protoBtn = $('#protoBtn'), protoFrame = $('#protoFrame'), protoMount = $('#protoMount');
  protoBtn.addEventListener('click', () => {
    const open = !protoFrame.classList.contains('is-open');
    protoFrame.classList.toggle('is-open', open);
    protoBtn.setAttribute('aria-expanded', String(open));
    protoBtn.textContent = open ? 'Ocultar el prototipo' : 'Explorar el prototipo BlueTwins';
    if (open && !protoMount.firstChild) {
      const ifr = document.createElement('iframe');
      ifr.src = 'https://bluetwinsmodel1.oceanotech.site/';
      ifr.title = 'Prototipo BlueTwins (entorno de demostración)';
      ifr.loading = 'lazy';
      ifr.referrerPolicy = 'strict-origin-when-cross-origin';
      ifr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
      protoMount.appendChild(ifr);
    }
    if (open) track('demo_open');
  });

  /* ---------- Formulario ---------- */
  const form = $('#leadForm'), msg = $('#formMsg'), btn = $('#submitBtn');
  const shownAt = Date.now();
  let started = false, tsToken = '';
  form.addEventListener('focusin', () => { if (!started) { started = true; track('form_start'); } });

  // Turnstile opcional
  const siteKey = ($('meta[name="turnstile-sitekey"]') || {}).content;
  if (siteKey) {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => window.turnstile && window.turnstile.render('#turnstileMount', { sitekey: siteKey, callback: t => { tsToken = t; }, 'expired-callback': () => { tsToken = ''; } });
    document.head.appendChild(s);
  }

  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  function setErr(input, bad) { const f = input.closest('.field'); if (f) f.classList.toggle('has-error', bad); return bad; }
  function validate() {
    let bad = false;
    bad = setErr($('#f-nombre'), $('#f-nombre').value.trim().length < 2) || bad;
    bad = setErr($('#f-correo'), !emailOk($('#f-correo').value.trim())) || bad;
    bad = setErr(motivo, !motivo.value) || bad;
    const c = !$('#f-consent').checked; $('#consentErr').style.display = c ? 'block' : 'none'; bad = c || bad;
    return !bad;
  }
  function show(kind, title, text) {
    msg.className = 'form-msg ' + (kind === 'ok' ? 'is-ok' : 'is-err');
    msg.innerHTML = ''; const b = document.createElement('b'); b.textContent = title; msg.appendChild(b); msg.appendChild(document.createTextNode(text));
    msg.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    msg.className = 'form-msg';
    if (!validate()) { const first = $('.has-error input, .has-error select', form); if (first) first.focus(); return; }
    const q = new URLSearchParams(location.search);
    const data = {
      nombre: $('#f-nombre').value.trim(), correo: $('#f-correo').value.trim(),
      organizacion: $('#f-org').value.trim(), cargo: $('#f-cargo').value.trim(),
      motivo: motivo.value, tecnologia: $('#f-tecnologia').value.trim(),
      mensaje: $('#f-mensaje').value.trim(), consent: true,
      web: $('#f-web').value, t: Date.now() - shownAt, turnstile: tsToken,
      origen: { referrer: document.referrer || '', utm_source: q.get('utm_source') || '', utm_medium: q.get('utm_medium') || '', utm_campaign: q.get('utm_campaign') || '', pagina: location.pathname }
    };
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Enviando…';
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch('/api/contacto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: ctl.signal });
      clearTimeout(to);
      let body = {}; try { body = await res.json(); } catch (_) {}
      if (res.ok && body.ok) {
        show('ok', 'Solicitud enviada.', ' Recibimos tu mensaje y lo revisará el equipo de OceanoTech Innova.');
        track('form_success', { motivo: data.motivo });
        form.reset(); applyMotivo(); tsToken = ''; if (window.turnstile) try { window.turnstile.reset(); } catch (_) {}
      } else {
        const m = (body.errors && Object.keys(body.errors).length) ? ' Revisa los campos marcados e inténtalo nuevamente.' : ' No pudimos enviar tu solicitud. Tus datos siguen en el formulario; inténtalo de nuevo o escríbenos a contacto@oceanotech.site.';
        if (body.errors) Object.keys(body.errors).forEach(k => { const i = form.elements[k]; if (i) setErr(i, true); });
        show('err', 'No se envió.', m);
        track('form_error', { status: res.status, code: body.code || '' });
      }
    } catch (err) {
      show('err', 'No se envió.', ' Hubo un problema de conexión. Tus datos siguen en el formulario; inténtalo de nuevo o escríbenos a contacto@oceanotech.site.');
      track('form_error', { status: 0, code: 'network' });
    } finally { btn.disabled = false; btn.textContent = label; }
  });
})();
