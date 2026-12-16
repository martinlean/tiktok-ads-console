// Servidor MCP (Model Context Protocol) do console, para usar pelo Claude como conector.
// Transporte "Streamable HTTP" sem estado: cada POST traz uma mensagem JSON-RPC (ou uma lista) e a resposta
// volta como JSON. Autenticação: o token na URL (/mcp/<MCP_TOKEN>) ou Authorization: Bearer <MCP_TOKEN>.
// As ferramentas (tools.js) chamam as rotas do próprio console por dentro, sem passar pela rede.
import { readBody, send } from '../http.js';
import { safeEqual } from '../crypto.js';
import { config } from '../config.js';
import { logEvent, one, q } from '../db.js';
import { ensureMigrated } from '../migrate.js';
import { accessOf, hasFeature } from '../services/plans.js';
import { withWs } from '../tenant.js';
import { TOOLS, PROMPTS } from './tools.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_TEXT = 120000;
const INSTRUCTIONS = `Console de TikTok Ads da Digital Mastery Hub. Sobe campanhas em massa em várias contas (tudo nasce pausado), gerencia catálogos de produtos (planilha no modelo do TikTok e link de feed que o TikTok relê sozinho), lê gasto e vendas atribuídas por UTM e aplica a regra de pausar/religar.
Regras: comece com status. Antes de criar_lote rode prever_lote e mostre o resumo. Nunca chame ativar_lote, ligar_pausar com ENABLE, ajustar_orcamento para aumentar ou ajustar_regras sem confirmação explícita do usuário: isso gasta dinheiro. Se status.tiktok for false, o app do TikTok ainda não foi aprovado: catálogos funcionam (planilha e feed) e campanhas podem sair como planilha_campanhas para criar à mão.`;

// Chama uma rota do console por dentro (mesmas validações do painel)
export function callApi(appHandler, method, path, body) {
  return new Promise((resolve) => {
    const headers = {};
    const chunks = [];
    let status = 200;
    const req = { method, url: path, headers: { 'content-type': 'application/json', host: 'mcp.internal' }, body: body ?? {}, internal: true, socket: {} };
    const res = {
      headersSent: false,
      setHeader(k, v) { headers[k.toLowerCase()] = v; },
      getHeader(k) { return headers[k.toLowerCase()]; },
      writeHead(s, h = {}) { status = s; for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = v; this.headersSent = true; return this; },
      write(d) { chunks.push(Buffer.from(d)); return true; },
      end(d) {
        if (d) chunks.push(Buffer.from(d));
        const text = Buffer.concat(chunks).toString('utf8');
        let data = text;
        if (String(headers['content-type'] || '').includes('json')) { try { data = JSON.parse(text); } catch {} }
        resolve({ status, headers, data });
      },
    };
    Promise.resolve(appHandler(req, res)).catch((e) => resolve({ status: 500, headers, data: { error: e.message } }));
  });
}

const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));

function textOf(data) {
  let t = typeof data === 'string' ? data : JSON.stringify(data, null, 1);
  if (t.length > MAX_TEXT) t = `${t.slice(0, MAX_TEXT)}\n… (cortado: ${t.length} caracteres no total; use filtros, limit/offset ou peça por partes)`;
  return t;
}

async function callTool(appHandler, name, args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { content: [{ type: 'text', text: `Ferramenta desconhecida: ${name}` }], isError: true };
  for (const k of tool.input.required || []) {
    if (args?.[k] === undefined || args?.[k] === null || args?.[k] === '') return { content: [{ type: 'text', text: `Falta o parâmetro obrigatório "${k}".` }], isError: true };
  }
  // call devolve uma rota [método, caminho, corpo]; calls devolve várias (lidas em ordem) e merge junta as respostas
  const reqs = tool.calls ? tool.calls(args || {}) : [tool.call(args || {})];
  const got = [];
  for (const [method, path, body] of reqs) {
    const r = await callApi(appHandler, method, path, body && typeof body === 'object' && !Array.isArray(body) ? clean(body) : body);
    if (r.status >= 400) {
      const msg = r.data?.error || (typeof r.data === 'string' ? r.data.replace(/<[^>]+>/g, ' ').trim().slice(0, 500) : `erro ${r.status}`);
      return { content: [{ type: 'text', text: `Erro (${r.status}): ${msg}` }], isError: true };
    }
    got.push(r.data);
  }
  const data = tool.merge ? tool.merge(got, args || {}) : tool.pick ? tool.pick(got[0]) : got[0];
  const out = { content: [{ type: 'text', text: textOf(data) }], isError: false };
  if (data && typeof data === 'object' && !Array.isArray(data)) out.structuredContent = data;
  return out;
}

const listTools = () => TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...t.annotations } }));
const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handleMessage(appHandler, m) {
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return fail(m?.id, -32600, 'mensagem JSON-RPC inválida');
  const isNote = m.id === undefined || m.id === null;
  const p = m.params || {};
  try {
    let result;
    switch (m.method) {
      case 'initialize':
        result = {
          protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0],
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: {} },
          serverInfo: { name: 'console-tiktok-ads', title: 'Kardume · TikTok Ads', version: '1.0.0' },
          instructions: INSTRUCTIONS,
        };
        break;
      case 'ping': result = {}; break;
      case 'tools/list': result = { tools: listTools() }; break;
      case 'tools/call': result = await callTool(appHandler, p.name, p.arguments); break;
      case 'prompts/list': result = { prompts: PROMPTS.map(({ name, title, description, arguments: a }) => ({ name, title, description, arguments: a })) }; break;
      case 'prompts/get': {
        const pr = PROMPTS.find((x) => x.name === p.name);
        if (!pr) return fail(m.id, -32602, `prompt desconhecido: ${p.name}`);
        result = { description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: pr.text(p.arguments || {}) } }] };
        break;
      }
      case 'resources/list': result = { resources: [] }; break;
      case 'resources/templates/list': result = { resourceTemplates: [] }; break;
      default:
        if (m.method.startsWith('notifications/')) return null;
        return isNote ? null : fail(m.id, -32601, `método não suportado: ${m.method}`);
    }
    return isNote ? null : ok(m.id, result);
  } catch (e) {
    console.error('mcp', m.method, e);
    return isNote ? null : fail(m.id, -32603, e.message);
  }
}

export async function mcpHandler(req, res, token, appHandler) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version', 'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'Mcp-Session-Id' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  // Cada cliente tem a sua chave (Ajustes → Conector do Claude). MCP_TOKEN do servidor = espaço 1.
  await ensureMigrated();
  token = String(token || '');
  let w = token.length >= 24 ? await one('SELECT * FROM workspaces WHERE mcp_token=$1', [token]) : null;
  if (!w && config.mcpToken && config.mcpToken.length >= 24 && safeEqual(token, config.mcpToken)) w = await one('SELECT * FROM workspaces WHERE id=1');
  if (!w) {
    await logEvent('warn', 'mcp', 'acesso ao MCP com chave errada', 'mcp.chave_errada');
    return send(res, 401, { error: 'chave do MCP inválida' }, cors);
  }
  if (!accessOf(w).ok) return send(res, 402, { error: 'assinatura do console não está ativa' }, cors);
  // último uso do link (Ajustes › Conector do Claude); grava no máximo 1 vez por minuto
  q(`UPDATE workspaces SET mcp_used_at=now() WHERE id=$1 AND (mcp_used_at IS NULL OR mcp_used_at < now() - interval '1 minute')`, [w.id]).catch(() => {});
  if (!(await withWs(w.id, () => hasFeature('mcp', w)))) return send(res, 403, { error: 'o conector do Claude faz parte dos planos Pro e Escala' }, cors);
  const app = appHandler;
  appHandler = (rq, rs) => { rq.ws = w.id; return app(rq, rs); };
  if (req.method === 'GET') return send(res, 405, { error: 'este servidor MCP não abre fluxo SSE; use POST' }, { ...cors, Allow: 'POST' });
  if (req.method === 'DELETE') { res.writeHead(204, cors); return res.end(); }
  if (req.method !== 'POST') return send(res, 405, { error: 'use POST' }, { ...cors, Allow: 'POST' });
  let body;
  try { body = await readBody(req, 25 * 1024 * 1024); } catch (e) { return send(res, e.status || 400, fail(null, -32700, e.message), cors); }
  if (body && body.raw !== undefined) return send(res, 400, fail(null, -32700, 'JSON inválido'), cors);
  const batch = Array.isArray(body);
  const out = [];
  for (const m of batch ? body : [body]) { const r = await handleMessage(appHandler, m); if (r) out.push(r); }
  if (!out.length) { res.writeHead(202, cors); return res.end(); }
  send(res, 200, batch ? out : out[0], cors);
}
