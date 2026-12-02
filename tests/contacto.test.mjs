import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, validate } from '../functions/api/contacto.js';

const baseEnv = () => ({ RESEND_API_KEY: 're_test', CONTACT_FROM_EMAIL: 'Web <web@example.test>', CONTACT_TO_EMAIL: 'dest@example.test' });
const good = (o = {}) => ({ nombre: 'Ana Pérez', correo: 'ana@empresa.cl', organizacion: 'Empresa', cargo: 'Innovación', motivo: 'integracion', tecnologia: 'Sensores O2', mensaje: 'Hola\nmundo <b>x</b>', consent: true, web: '', t: 9000, origen: { utm_source: 'test' }, ...o });
const req = (body, headers = {}) => new Request('https://oceanotech.site/api/contacto', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://oceanotech.site', 'CF-Connecting-IP': '1.1.1.' + Math.floor(Math.random() * 250), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
let sent = [];
const mockFetch = (status = 200) => { sent = []; globalThis.fetch = async (url, init) => { sent.push({ url: String(url), init }); return new Response('{"id":"1"}', { status }); }; };

test('503 si falta configuración (no simula éxito)', async () => {
  const r = await onRequestPost({ request: req(good()), env: {} });
  assert.equal(r.status, 503); assert.equal((await r.json()).ok, false);
});
test('envía por Resend con datos escapados y reply_to', async () => {
  mockFetch(); const r = await onRequestPost({ request: req(good()), env: baseEnv() });
  assert.equal(r.status, 200); assert.equal((await r.json()).ok, true);
  assert.equal(sent.length, 1); assert.equal(sent[0].url, 'https://api.resend.com/emails');
  const b = JSON.parse(sent[0].init.body);
  assert.equal(b.reply_to, 'ana@empresa.cl'); assert.deepEqual(b.to, ['dest@example.test']);
  assert.ok(b.html.includes('&lt;b&gt;x&lt;/b&gt;')); assert.ok(!/[\r\n]/.test(b.subject));
  assert.equal(sent[0].init.headers.Authorization, 'Bearer re_test');
});
test('422 con errores de validación', async () => {
  mockFetch(); const r = await onRequestPost({ request: req(good({ correo: 'mal', motivo: 'zzz', nombre: '' , consent: false})), env: baseEnv() });
  assert.equal(r.status, 422); const j = await r.json(); assert.ok(j.errors.correo && j.errors.motivo && j.errors.nombre && j.errors.consent); assert.equal(sent.length, 0);
});
test('honeypot y envío demasiado rápido: no se envía correo', async () => {
  mockFetch(); await onRequestPost({ request: req(good({ web: 'spam' })), env: baseEnv() });
  await onRequestPost({ request: req(good({ t: 300 })), env: baseEnv() }); assert.equal(sent.length, 0);
});
test('rechaza origen ajeno, JSON inválido y content-type erróneo', async () => {
  mockFetch(); const env = baseEnv();
  assert.equal((await onRequestPost({ request: req(good(), { Origin: 'https://evil.test' }), env })).status, 403);
  assert.equal((await onRequestPost({ request: req('{no', {}), env })).status, 400);
  assert.equal((await onRequestPost({ request: req(good(), { 'Content-Type': 'text/plain' }), env })).status, 415);
});
test('límite de frecuencia por IP', async () => {
  mockFetch(); const env = baseEnv(); const h = { 'CF-Connecting-IP': '9.9.9.9' }; let last;
  for (let i = 0; i < 6; i++) last = await onRequestPost({ request: req(good(), h), env });
  assert.equal(last.status, 429);
});
test('Turnstile: falla sin token válido y pasa con token válido', async () => {
  const env = { ...baseEnv(), TURNSTILE_SECRET_KEY: 's' };
  globalThis.fetch = async (u) => String(u).includes('turnstile') ? new Response('{"success":false}') : new Response('{}');
  assert.equal((await onRequestPost({ request: req(good()), env })).status, 400);
  sent = []; globalThis.fetch = async (u, i) => { sent.push(String(u)); return String(u).includes('turnstile') ? new Response('{"success":true}') : new Response('{"id":"1"}'); };
  assert.equal((await onRequestPost({ request: req(good({ turnstile: 'tok' })), env })).status, 200);
});
test('502 si el proveedor de correo falla', async () => {
  mockFetch(500); assert.equal((await onRequestPost({ request: req(good()), env: baseEnv() })).status, 502);
});
test('validate recorta y normaliza', () => {
  const { data, errors } = validate({ nombre: '  Ana  ', correo: 'ANA@X.CL ', motivo: 'otro', consent: true });
  assert.equal(data.nombre, 'Ana'); assert.equal(data.correo, 'ana@x.cl'); assert.deepEqual(errors, {});
});
