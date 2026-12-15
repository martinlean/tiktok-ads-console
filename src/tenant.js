// Espaço de trabalho (cliente) da requisição atual. Cada rota e cada volta do worker roda dentro de withWs(id, fn);
// as consultas leem o ID daqui com ws(). Sem espaço definido, ws() falha (nunca cai em dados de outro cliente).
import { AsyncLocalStorage } from 'node:async_hooks';

const als = new AsyncLocalStorage();
export const withWs = (id, fn) => als.run({ ws: Number(id) }, fn);
export function ws() {
  const s = als.getStore();
  if (!s?.ws) throw new Error('espaço de trabalho não definido');
  return s.ws;
}
export const wsOrNull = () => als.getStore()?.ws || null;
