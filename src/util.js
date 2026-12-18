export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
// Data YYYY-MM-DD no fuso indicado
export function dayIn(tz, d = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
}
// "YYYY-MM-DD HH:MM:SS" em UTC
// Data e hora digitadas no modelo ("AAAA-MM-DDTHH:MM", sem fuso) são horário de Brasília (o servidor roda em UTC).
export function brTime(s) { const v = String(s || ''); return new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(v) ? `${v.length === 16 ? `${v}:00` : v}-03:00` : v); }
export function tiktokTime(d = new Date()) { return d.toISOString().slice(0, 19).replace('T', ' '); }
// Preenche o padrão de nome: {produto} {data} {conta} {n} {video} {lote}
export function fillName(pattern, vars) {
  return String(pattern || '{produto}_{data}_{conta}_{n}').replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)).replace(/\s+/g, ' ').trim().slice(0, 500);
}
// Último pedaço depois de "|" (UTM com o ID no fim)
export function idFromUtm(v) {
  if (!v) return null;
  const last = String(v).split('|').pop().trim();
  return /^\d{6,}$/.test(last) ? last : null;
}
