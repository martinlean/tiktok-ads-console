// Kardume: tela "regras". Carregado depois de app.js (núcleo) e antes de app-boot.js; tudo no mesmo escopo global.
ROUTES.regras = async () => {
  const d = await api('GET', '/api/rules');
  const s = d.settings;
  view().innerHTML = `<div class="head"><div class="eyebrow">${ic('regras')}Anúncios</div><h1>Regras</h1><span class="sub">roda a cada minuto no worker</span></div>
  ${s.mode !== 'act' ? '<div class="banner info">Modo "só avisar": a regra calcula e avisa no Telegram, mas não pausa nada. Deixe assim por 2 a 3 dias e compare com o que você faria.</div>' : '<div class="banner">Modo "agir": a regra pausa e religa conjuntos no TikTok.</div>'}
  <div class="card"><h2>Chaves</h2>
    <div class="switch"><div><b>Pausar</b><div class="small muted">conjunto ativo com gasto do dia ≥ mínimo e ROI abaixo do alvo (sem venda = ROI 0)</div></div><input type="checkbox" id="pause" ${s.pause_enabled ? 'checked' : ''}></div>
    <div class="switch"><div><b>Religar</b><div class="small muted">só o que a própria regra pausou, quando a venda atrasada chega e o ROI volta ao alvo</div></div><input type="checkbox" id="resume" ${s.resume_enabled ? 'checked' : ''}></div>
    <div class="switch"><div><b>Modo</b><div class="small muted">comece em "só avisar"</div></div><select id="mode" style="width:auto"><option value="notify" ${s.mode !== 'act' ? 'selected' : ''}>Só avisar</option><option value="act" ${s.mode === 'act' ? 'selected' : ''}>Agir no TikTok</option></select></div>
    <div class="switch"><div><b>Fonte de vendas no ar</b><div class="small muted">desligue se o webhook do gateway estiver com problema: a regra para de agir (erro nunca vira "zero vendas")</div></div><input type="checkbox" id="srcok" ${s.sales_source_ok ? 'checked' : ''}></div>
  <h3>Limites</h3><div class="form">
    <label>Gasto mínimo do dia para pausar<input type="number" step="0.01" id="minspend" value="${s.min_spend}"></label>
    <label>ROI mínimo (receita ÷ gasto)<input type="number" step="0.1" id="minroi" value="${s.min_roi}"></label>
    <label>Máximo de ações por rodada<input type="number" id="maxact" value="${s.max_actions}"></label>
    <label>Conversão de moeda (JSON)<input id="fx" class="mono" value="${esc(JSON.stringify(s.fx || {}))}" placeholder='{"USD:BRL": 5.4}'></label>
  </div><div class="row" style="margin-top:12px"><button class="btn primary" id="save">Salvar</button></div></div>
  <div class="card"><h2>Agora (prévia do que a regra faria)</h2>${d.decisions.length ? `<table><thead><tr><th>Conjunto</th><th>Conta</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Decisão</th></tr></thead><tbody>
    ${d.decisions.map((x) => `<tr><td>${esc(x.name)}<div class="mono small muted">${x.adgroup_id}</div></td><td>${esc(x.account)}</td><td class="n">${money(x.spend)}</td><td class="n">${x.sales}</td><td class="n">${x.roi === null ? '—' : num(x.roi, 2)}</td>
    <td><span class="tag ${x.action === 'pause' ? 'err' : x.action === 'resume' ? 'ok' : ''}">${{ pause: 'pausar', resume: 'religar', skip: 'não julga' }[x.action]}</span> <span class="small muted">${esc(x.reason)}</span></td></tr>`).join('')}</tbody></table>` : emptyState('check', 'Nada a fazer agora', 'Nenhum conjunto para pausar ou religar.')}</div>
  <div class="card"><h2>Histórico</h2>${d.actions.length ? `<table><thead><tr><th>Quando</th><th>Conjunto</th><th>Ação</th><th class="n">Gasto</th><th class="n">Vendas</th><th class="n">ROI</th><th>Motivo</th><th>Resultado</th></tr></thead><tbody>
    ${d.actions.map((a) => `<tr><td>${when(a.at)}</td><td class="small">${esc(a.adgroup_name || '')}${a.account ? ` <span class="muted">· ${esc(a.account)}</span>` : ''}<div class="muted mono">${a.adgroup_id}</div></td><td>${a.action === 'pause' ? 'pausar' : 'religar'}${a.mode === 'notify' ? ' <span class="muted small">(aviso)</span>' : ''}</td><td class="n">${money(a.spend)}</td><td class="n">${a.sales}</td><td class="n">${num(a.roi, 2)}</td><td class="small">${esc(a.reason)}</td><td>${a.ok === true ? '<span class="tag ok">feito</span>' : a.ok === false ? `<span class="tag err" title="${esc(a.error)}">falhou</span>` : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table>` : emptyState('clock', 'Nenhuma ação ainda', 'O que a regra pausar ou religar aparece aqui.')}</div>`;
  $('#save').onclick = (e) => run(e.target, async () => {
    let fx; try { fx = JSON.parse($('#fx').value || '{}'); } catch { throw new Error('conversão de moeda: JSON inválido'); }
    if ($('#mode').value === 'act' && !confirm('Modo "agir": a regra vai pausar e religar conjuntos de verdade. Confirmar?')) return;
    await api('PUT', '/api/rules', { pause_enabled: $('#pause').checked, resume_enabled: $('#resume').checked, mode: $('#mode').value, sales_source_ok: $('#srcok').checked,
      min_spend: $('#minspend').value, min_roi: $('#minroi').value, max_actions: $('#maxact').value, fx });
    toast('Regra salva'); route();
  });
};

/* ======================= Ajustes ======================= */
