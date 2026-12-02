/**
 * POST /api/contacto — recepción real de solicitudes comerciales (Cloudflare Pages Function).
 *
 * Variables de entorno (Settings → Variables and Secrets del proyecto de Pages):
 *   RESEND_API_KEY        (secreto, obligatoria)  clave de la API de Resend
 *   CONTACT_TO_EMAIL      (obligatoria)           destino(s) de los leads, separados por coma
 *   CONTACT_FROM_EMAIL    (obligatoria)           remitente de un dominio verificado en Resend,
 *                                                 p. ej.  "OceanoTech Web <web@tu-dominio-verificado>"
 *   TURNSTILE_SECRET_KEY  (secreto, recomendada)  activa la verificación de Cloudflare Turnstile
 *   ALLOWED_ORIGINS       (opcional)              orígenes extra permitidos, separados por coma
 *   CRM_WEBHOOK_URL       (opcional)              recibe el lead como JSON (para integrar un CRM)
 * Bindings KV (opcionales):
 *   RATE_LIMIT            límite de frecuencia persistente por IP
 *   LEADS                 respaldo de cada lead recibido
 *
 * Si falta alguna variable obligatoria la función responde 503: nunca simula un envío exitoso.
 */

export const MOTIVOS = {
  operacion: 'Solución para una operación acuícola',
  innovacion: 'Innovación o transformación digital',
  integracion: 'Integración tecnológica',
  investigacion: 'Colaboración técnica o investigación',
  inversion: 'Inversión o alianza estratégica',
  otro: 'Otro'
};

const MAX_BODY = 20_000;
const RATE_MAX = 5;            // solicitudes
const RATE_WINDOW = 3600;      // por hora y por IP
const MIN_FILL_MS = 2500;      // un humano tarda más que esto en completar el formulario
const mem = new Map();         // respaldo en memoria (por instancia) si no hay KV

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }
  });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const oneLine = v => v.replace(/[\r\n]+/g, ' ');
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

export function validate(input) {
  const errors = {};
  const d = {
    nombre: clean(input.nombre, 100),
    correo: clean(input.correo, 254).toLowerCase(),
    organizacion: clean(input.organizacion, 120),
    cargo: clean(input.cargo, 120),
    motivo: clean(input.motivo, 30),
    tecnologia: clean(input.tecnologia, 300),
    mensaje: clean(input.mensaje, 4000)
  };
  if (d.nombre.length < 2) errors.nombre = 'required';
  if (!EMAIL.test(d.correo)) errors.correo = 'invalid';
  if (!Object.prototype.hasOwnProperty.call(MOTIVOS, d.motivo)) errors.motivo = 'invalid';
  if (input.consent !== true) errors.consent = 'required';
  return { data: d, errors };
}

function originAllowed(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // llamadas sin Origin (no navegador) quedan igualmente sujetas a las demás defensas
  const self = new URL(request.url).origin;
  const extra = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return origin === self || extra.includes(origin);
}

async function rateLimited(env, ip) {
  const key = 'rl:' + ip;
  if (env.RATE_LIMIT) {
    const n = parseInt((await env.RATE_LIMIT.get(key)) || '0', 10);
    if (n >= RATE_MAX) return true;
    await env.RATE_LIMIT.put(key, String(n + 1), { expirationTtl: RATE_WINDOW });
    return false;
  }
  const now = Date.now();
  const rec = mem.get(key);
  if (!rec || now - rec.t > RATE_WINDOW * 1000) { mem.set(key, { t: now, n: 1 }); return false; }
  if (rec.n >= RATE_MAX) return true;
  rec.n++;
  return false;
}

async function verifyTurnstile(env, token, ip) {
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token || '' });
  if (ip && ip !== 'unknown') body.set('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  return j.success === true;
}

function buildEmail(d, lead) {
  const rows = [
    ['Nombre', d.nombre], ['Correo', d.correo], ['Organización', d.organizacion || '—'], ['Cargo / área', d.cargo || '—'],
    ['Motivo', MOTIVOS[d.motivo]], ...(d.tecnologia ? [['Tecnología o sistema', d.tecnologia]] : []),
    ['Mensaje', d.mensaje || '—'],
    ['Origen', [lead.origen.utm_source, lead.origen.utm_medium, lead.origen.utm_campaign].filter(Boolean).join(' / ') || lead.origen.referrer || 'directo'],
    ['Recibido', lead.recibido]
  ];
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');
  const html = '<table cellpadding="6" style="font-family:system-ui,sans-serif;font-size:14px;border-collapse:collapse">' +
    rows.map(([k, v]) => `<tr><td style="color:#667;vertical-align:top"><b>${esc(k)}</b></td><td style="white-space:pre-wrap">${esc(String(v))}</td></tr>`).join('') + '</table>';
  return { text, html };
}

export async function onRequestPost({ request, env, waitUntil }) {
  // 1. Configuración: sin ella no se simula nada.
  const to = (env.CONTACT_TO_EMAIL || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!env.RESEND_API_KEY || !env.CONTACT_FROM_EMAIL || !to.length) {
    console.error('contacto: faltan RESEND_API_KEY, CONTACT_FROM_EMAIL o CONTACT_TO_EMAIL');
    return json({ ok: false, code: 'not_configured' }, 503);
  }

  // 2. Origen, tipo y tamaño.
  if (!originAllowed(request, env)) return json({ ok: false, code: 'forbidden_origin' }, 403);
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return json({ ok: false, code: 'bad_content_type' }, 415);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, code: 'too_large' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { return json({ ok: false, code: 'bad_json' }, 400); }
  if (!input || typeof input !== 'object') return json({ ok: false, code: 'bad_json' }, 400);

  // 3. Antispam silencioso: honeypot y tiempo mínimo.
  if (clean(input.web, 50) !== '' || !(Number(input.t) >= MIN_FILL_MS)) return json({ ok: true });

  // 4. Frecuencia.
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await rateLimited(env, ip)) return json({ ok: false, code: 'rate_limited' }, 429, { 'Retry-After': String(RATE_WINDOW) });

  // 5. Validación en servidor.
  const { data, errors } = validate(input);
  if (Object.keys(errors).length) return json({ ok: false, code: 'validation', errors }, 422);

  // 6. Turnstile (si está configurado).
  if (env.TURNSTILE_SECRET_KEY) {
    let ok = false;
    try { ok = await verifyTurnstile(env, clean(input.turnstile, 2048), ip); } catch (e) { console.error('contacto: turnstile', e && e.message); }
    if (!ok) return json({ ok: false, code: 'captcha' }, 400);
  }

  // 7. Envío por correo transaccional.
  const o = input.origen && typeof input.origen === 'object' ? input.origen : {};
  const lead = {
    ...data,
    origen: {
      referrer: clean(o.referrer, 300), utm_source: clean(o.utm_source, 80), utm_medium: clean(o.utm_medium, 80),
      utm_campaign: clean(o.utm_campaign, 80), pagina: clean(o.pagina, 200)
    },
    recibido: new Date().toISOString()
  };
  const { text, html } = buildEmail(data, lead);
  let res;
  try {
    res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.CONTACT_FROM_EMAIL, to, reply_to: data.correo,
        subject: oneLine(`[Web] ${MOTIVOS[data.motivo]} — ${data.organizacion || data.nombre}`).slice(0, 200),
        text, html
      })
    });
  } catch (e) {
    console.error('contacto: red hacia Resend', e && e.message);
    return json({ ok: false, code: 'send_failed' }, 502);
  }
  if (!res.ok) {
    console.error('contacto: Resend respondió', res.status, (await res.text().catch(() => '')).slice(0, 300));
    return json({ ok: false, code: 'send_failed' }, 502);
  }

  // 8. Respaldo y CRM (no bloquean ni invalidan la respuesta).
  const side = [];
  if (env.LEADS) side.push(env.LEADS.put('lead:' + lead.recibido + ':' + crypto.randomUUID(), JSON.stringify(lead)).catch(e => console.error('contacto: KV', e && e.message)));
  if (env.CRM_WEBHOOK_URL) side.push(fetch(env.CRM_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) }).catch(e => console.error('contacto: CRM', e && e.message)));
  if (side.length && typeof waitUntil === 'function') waitUntil(Promise.all(side));

  return json({ ok: true });
}

export const onRequest = ({ request }) =>
  json({ ok: false, code: 'method_not_allowed' }, 405, { Allow: 'POST' });
