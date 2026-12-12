/* =====================================================================
   AGENDA - Etapa 1 (alertas na tela + notificacao do navegador)
   Carregar no index.html DEPOIS do script principal:
   <script src="agenda.js?v=1"></script>
   Usa as variaveis globais do sistema: sb (Supabase) e app.
===================================================================== */
(function () {
  'use strict';

  const PRESETS = [
    { m: 1440, t: '1 dia antes' }, { m: 120, t: '2 horas antes' }, { m: 60, t: '1 hora antes' },
    { m: 30, t: '30 min antes' }, { m: 15, t: '15 min antes' }, { m: 0, t: 'Na hora' }
  ];
  const SNOOZES = [
    { m: 10, t: '10 minutos' }, { m: 30, t: '30 minutos' }, { m: 60, t: '1 hora' }, { m: 1440, t: '1 dia' }
  ];
  const POLL_MS = 30000;
  const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const TG_BOT = 'agenda_sistema_chamados_bot';
  let tgVinculado = false, tgPoll = null;

  let visao = 'dia', ref = new Date(), lista = [], usuarios = [];
  let editId = null, selLemb = new Set(), customLemb = new Set();
  const toasts = new Map();
  let ultimoUsuario = '';

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const isoDia = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const fmtHora = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const fmtDataHora = d => d.toLocaleDateString('pt-BR') + ' ' + fmtHora(d);
  const meuEmail = () => ((app.usuarioAtual && app.usuarioAtual.email) || '').toLowerCase();
  const meuNome = () => app.usuarioAtual ? ((app.usuarioAtual.user_metadata && app.usuarioAtual.user_metadata.full_name) || app.usuarioAtual.email) : '';
  const perms = () => app.obterPermissoes();
  const podeAgenda = () => perms().agenda !== false;
  const verTodos = () => perms().agendaTodos === true;

  function rotulo(m) {
    if (m === 0) return 'Na hora';
    if (m % 1440 === 0) return (m / 1440) + (m === 1440 ? ' dia antes' : ' dias antes');
    if (m % 60 === 0) return (m / 60) + (m === 60 ? ' hora antes' : ' horas antes');
    return m + ' min antes';
  }
  function dur(min) {
    min = Math.abs(min);
    if (min < 60) return min + ' min';
    if (min < 1440) return Math.round(min / 60) + ' h';
    return Math.round(min / 1440) + ' d';
  }
  function relativo(ini) {
    const diff = Math.round((ini - Date.now()) / 60000);
    if (diff > 0) return 'começa em ' + dur(diff);
    if (diff >= -1) return 'é agora';
    return 'começou há ' + dur(diff);
  }

  /* ------------------------------ CSS + HTML ------------------------------ */
  function injetarCSS() {
    const st = document.createElement('style');
    st.textContent = `
    .ag-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:18px}
    .ag-bar select{width:auto;height:38px;padding:0 10px}
    .ag-label{font-weight:700;font-size:1.02em;color:var(--text);text-transform:capitalize}
    .ag-seg{display:inline-flex;border:2px solid var(--border);border-radius:8px;overflow:hidden}
    .ag-seg button{border:none;background:var(--bg2);color:var(--text2);padding:8px 14px;cursor:pointer;font-family:inherit;font-weight:600;font-size:.85em}
    .ag-seg button.on{background:linear-gradient(135deg,var(--primary),var(--dark));color:#fff}
    .ag-item{display:flex;gap:14px;align-items:flex-start;padding:14px;border-radius:12px;background:var(--bg2);border-left:4px solid var(--primary);margin-bottom:10px}
    .ag-s-ok{border-left-color:#10b981!important;background:rgba(16,185,129,.12)!important}
    .ag-s-atraso{border-left-color:#ef4444!important;background:rgba(239,68,68,.12)!important}
    .ag-s-andamento{border-left-color:#f59e0b!important;background:rgba(245,158,11,.14)!important}
    .ag-s-futuro{border-left-color:var(--primary)}
    .ag-pill{font-size:.72em;font-weight:700;padding:2px 9px;border-radius:12px;margin-left:6px;white-space:nowrap;display:inline-block}
    .ag-pill.ok{background:rgba(16,185,129,.2);color:#059669}
    .ag-pill.atraso{background:rgba(239,68,68,.2);color:#dc2626}
    .ag-pill.andamento{background:rgba(245,158,11,.22);color:#b45309}
    .ag-pill.futuro{background:rgba(37,99,235,.15);color:var(--primary)}
    body.dark-mode .ag-pill.ok,body.dark-mode .ag-c-ok{color:#34d399!important}
    body.dark-mode .ag-pill.atraso,body.dark-mode .ag-c-atraso{color:#f87171!important}
    body.dark-mode .ag-pill.andamento,body.dark-mode .ag-c-andamento{color:#fbbf24!important}
    .ag-legenda span{cursor:help}
    .ag-ajuda-btn{border:1px solid var(--border);background:var(--bg2);color:var(--text2);border-radius:8px;padding:3px 10px;cursor:pointer;font-family:inherit;font-size:.95em}
    .ag-ajuda-btn:hover{border-color:var(--primary);color:var(--primary)}
    .ag-ajuda{background:var(--bg2);border-left:4px solid var(--primary);border-radius:10px;padding:12px 16px;margin:0 0 14px;font-size:.86em;line-height:1.55;display:grid;gap:4px}
    .ag-legenda{display:flex;gap:16px;flex-wrap:wrap;font-size:.8em;color:var(--text2);margin:-4px 0 14px}
    .ag-hora{font-weight:800;color:var(--primary);min-width:48px}
    .ag-corpo{flex:1;min-width:0}
    .ag-tit{font-weight:700;color:var(--text);word-break:break-word}
    .ag-meta,.ag-lemb{font-size:.8em;color:var(--text2);margin-top:3px}
    .ag-desc{font-size:.86em;color:var(--text);margin-top:6px;white-space:pre-wrap;word-break:break-word}
    .ag-tag{font-size:.7em;font-weight:700;padding:2px 8px;border-radius:10px;background:rgba(239,68,68,.15);color:#dc2626;margin-left:6px}
    .ag-tag.ok{background:rgba(16,185,129,.15);color:#059669}
    .ag-acoes{display:flex;gap:4px;flex-shrink:0}
    .ag-acoes button{border:1px solid var(--border);background:var(--card);border-radius:8px;padding:5px 8px;cursor:pointer;font-size:.9em}
    .ag-acoes button:hover{border-color:var(--primary)}
    .ag-semana{display:grid;grid-template-columns:repeat(7,minmax(190px,1fr));gap:10px;overflow-x:auto;padding-bottom:6px}
    .ag-col{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:8px;min-height:120px}
    .ag-col.hoje{border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.15)}
    .ag-col-h{font-size:.78em;font-weight:700;text-transform:capitalize;color:var(--text2);margin-bottom:8px;text-align:center}
    .ag-col .ag-item{flex-wrap:wrap;padding:8px;gap:6px;font-size:.92em}
    .ag-col .ag-acoes{width:100%}
    .modal-content .ag-chk{display:inline-flex;align-items:center;gap:6px;margin:0 14px 8px 0;font-weight:500;font-size:.9em;cursor:pointer}
    #agToasts{position:fixed;right:16px;bottom:16px;z-index:5000;display:flex;flex-direction:column;gap:10px;max-width:340px;width:calc(100vw - 32px)}
    .ag-toast{background:var(--card);color:var(--text);border-radius:14px;border-left:5px solid var(--warning);box-shadow:0 10px 30px rgba(0,0,0,.28);padding:14px 16px;font-size:.9em;animation:fadeIn .3s ease-out}
    .ag-toast-h{font-weight:800;margin-bottom:4px;word-break:break-word}
    .ag-toast-a,.ag-toast-s{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:10px}
    .ag-toast button{border:none;border-radius:8px;padding:6px 10px;cursor:pointer;font-family:inherit;font-weight:600;font-size:.85em;background:var(--primary);color:#fff}
    .ag-toast button.cz{background:var(--border);color:var(--text)}
    .ag-toast button.vd{background:var(--success)}
    .ag-toast select{width:auto;height:30px;padding:0 6px;font-size:.85em}
    .ag-mes{display:grid;grid-template-columns:repeat(7,minmax(105px,1fr));gap:6px;overflow-x:auto;padding-bottom:6px}
    .ag-mes-h{text-align:center;font-size:.75em;font-weight:700;color:var(--text2);text-transform:uppercase;padding:4px 0}
    .ag-cel{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:6px;min-height:96px;cursor:pointer}
    .ag-cel:hover{border-color:var(--primary)}
    .ag-cel.fora{opacity:.45}
    .ag-cel.hoje{border-color:var(--primary);box-shadow:0 0 0 2px rgba(37,99,235,.15)}
    .ag-cel-n{font-weight:700;font-size:.8em;color:var(--text2);margin-bottom:4px}
    .ag-chip{font-size:.72em;background:rgba(37,99,235,.12);color:var(--primary);border-radius:6px;padding:2px 5px;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ag-c-ok{background:rgba(16,185,129,.2)!important;color:#059669!important}
    .ag-c-atraso{background:rgba(239,68,68,.2)!important;color:#dc2626!important}
    .ag-c-andamento{background:rgba(245,158,11,.25)!important;color:#b45309!important}
    .ag-mais{font-size:.7em;color:var(--text2);font-weight:600}
    `;
    document.head.appendChild(st);
  }

  function injetarHTML() {
    document.querySelector('main').insertAdjacentHTML('beforeend', `
    <section id="agendaSection" class="hidden">
      <div class="page-header">
        <div><h1>📆 Agenda</h1><p>Compromissos com avisos antes da hora</p></div>
        <div style="margin-left:auto;display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-info" id="agBtnNotif" onclick="AG.ativarNotif()">🔔 Ativar notificações</button>
          <button class="btn btn-sm btn-success" id="agBtnTg" onclick="AG.telegram()">✈️ Vincular Telegram</button>
          <button class="btn btn-sm" style="background:var(--border);color:var(--text);" onclick="AG.imprimir()">🖨️ Imprimir</button>
          <button class="btn btn-primary" onclick="AG.novo()">+ Novo compromisso</button>
        </div>
      </div>
      <div class="section">
        <div class="ag-bar">
          <button class="btn btn-sm" style="background:var(--border);color:var(--text);" onclick="AG.nav(-1)">◀</button>
          <button class="btn btn-sm" style="background:var(--border);color:var(--text);" onclick="AG.hoje()">Hoje</button>
          <button class="btn btn-sm" style="background:var(--border);color:var(--text);" onclick="AG.nav(1)">▶</button>
          <span class="ag-label" id="agLabel"></span>
          <select id="agMes" onchange="AG.irPara()" title="Mês"></select>
          <select id="agAno" onchange="AG.irPara()" title="Ano"></select>
          <div class="ag-seg" style="margin-left:auto;">
            <button id="agV-dia" class="on" onclick="AG.setVisao('dia')">Dia</button>
            <button id="agV-semana" onclick="AG.setVisao('semana')">Semana</button>
            <button id="agV-mes" onclick="AG.setVisao('mes')">Mês</button>
          </div>
          <span id="agRespWrap" style="display:none;"><select id="agResp" onchange="AG.carregar()"></select></span>
          <label style="display:flex;align-items:center;gap:6px;font-size:.85em;color:var(--text2);font-weight:500;cursor:pointer;">
            <input type="checkbox" id="agSom" onchange="AG.somToggle(this.checked)"> 🔊 Som
          </label>
        </div>
        <div class="ag-legenda">
          <span title="${DICA.atraso}">🔴 Atrasado</span>
          <span title="${DICA.andamento}">🟡 Em andamento</span>
          <span title="${DICA.ok}">🟢 Concluído</span>
          <span title="${DICA.futuro}">🔵 Agendado</span>
          <button type="button" class="ag-ajuda-btn" onclick="AG.ajuda()">❓ Entenda as cores</button>
        </div>
        <div id="agAjuda" class="ag-ajuda" style="display:none;">
          <div><b>🔴 Atrasado</b> — a hora do compromisso passou e ninguém clicou em nada. Pede atenção.</div>
          <div><b>🟡 Em andamento</b> — alguém já viu o aviso (clicou em Abrir, Fechar ou Lembrar de novo) ou marcou no botão 🟡 do compromisso, mas ainda não concluiu.</div>
          <div><b>🟢 Concluído</b> — foi finalizado com o botão ✅.</div>
          <div><b>🔵 Agendado</b> — ainda vai acontecer.</div>
          <div style="margin-top:6px;color:var(--text2);">Dica: passe o mouse sobre a etiqueta de cada compromisso para ver o significado. No calendário do mês, a cor segue a mesma regra.</div>
        </div>
        <div id="agLista"></div>
      </div>
    </section>`);

    document.body.insertAdjacentHTML('beforeend', `
    <div id="agToasts"></div>
    <div id="agTgModal" class="modal">
      <div class="modal-content">
        <div class="modal-header">✈️ Vincular Telegram</div>
        <p style="font-size:.92em;">O vínculo é da sua conta: depois de vinculado, os avisos chegam no Telegram onde você aceitou, esteja você onde estiver.</p>
        <p style="font-size:.92em;"><strong>Opção 1 — Telegram neste computador:</strong><br><a id="agTgLink" href="#" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700;">Abrir o bot no Telegram</a> e tocar em Iniciar.</p>
        <p style="font-size:.92em;"><strong>Opção 2 — Telegram só no celular:</strong><br>No celular, abra <b id="agTgBot"></b>, toque em Iniciar e envie exatamente esta mensagem:</p>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <code id="agTgCmd" style="background:var(--bg2);padding:8px 12px;border-radius:8px;word-break:break-all;font-size:.85em;"></code>
          <button type="button" class="btn btn-sm btn-info" onclick="AG.copiarTg()">📋 Copiar</button>
        </div>
        <p style="font-size:.8em;color:var(--text2);">O código vale 15 minutos. Esta janela fecha sozinha quando o vínculo for confirmado.</p>
        <div class="modal-footer"><button class="btn" style="background:var(--border);color:var(--text);" onclick="AG.fecharTg()">Fechar</button></div>
      </div>
    </div>
    <div id="agModal" class="modal">
      <div class="modal-content wide">
        <div class="modal-header" id="agModalTitulo">📆 Novo compromisso</div>
        <div id="agMsg"></div>
        <div class="modal-grid">
          <div class="field field-full"><label>Título *</label><input id="agTitulo" type="text" placeholder="Ex: Visita técnica - Mercado Central"></div>
          <div class="field"><label>Data *</label><input id="agData" type="date"></div>
          <div class="field"><label>Hora *</label><input id="agHora" type="time"></div>
          <div class="field field-full">
            <label>Cliente</label>
            <div class="cliente-search-wrap">
              <input id="agCliente" type="text" placeholder="🔍 Digite o nome ou CNPJ do cliente..." autocomplete="off" oninput="buscarClientesRicoFiltro('agCliente','agCliDropdown')">
              <div class="cliente-dropdown" id="agCliDropdown"></div>
            </div>
          </div>
          <div class="field"><label>Responsável</label><select id="agRespSel"></select></div>
          <div class="field"><label>Chamado vinculado (nº, opcional)</label><input id="agChamado" type="number" min="1" placeholder="Ex: 123"></div>
          <div class="field field-full"><label>Observações</label><textarea id="agDesc" placeholder="Detalhes do compromisso..."></textarea></div>
          <div style="grid-column:1/-1;">
            <label style="font-weight:600;font-size:.88em;display:block;margin-bottom:8px;">🔔 Avisar</label>
            <div id="agLembBox"></div>
            <div style="display:flex;gap:8px;align-items:center;margin-top:4px;flex-wrap:wrap;">
              <span style="font-size:.85em;color:var(--text2);">Personalizado:</span>
              <input id="agLembNum" type="number" min="1" placeholder="Qtd" style="width:80px;">
              <select id="agLembUn" style="width:110px;"><option value="1">minutos</option><option value="60">horas</option><option value="1440">dias</option></select>
              <button type="button" class="btn btn-sm btn-info" onclick="AG.addLemb()">+ Adicionar</button>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn" style="background:var(--border);color:var(--text);" onclick="AG.fecharModal()">Cancelar</button>
          <button class="btn btn-primary" id="agBtnSalvar" onclick="AG.salvar()">💾 Salvar</button>
        </div>
      </div>
    </div>`);

    const nav = document.querySelector('.topbar-row2 nav');
    const b = document.createElement('button');
    b.id = 'nav-btn-agenda';
    b.innerHTML = '📆 Agenda';
    b.onclick = () => abrirAgenda(b);
    nav.appendChild(b);
  }

  /* ------------------------------ DADOS ------------------------------ */
  async function carregarUsuarios() {
    if (usuarios.length) return;
    try {
      const { data } = await sb.from('usuarios').select('nome,email').order('nome', { ascending: true });
      usuarios = (data || []).filter(u => u.email);
    } catch (e) { /* mantem vazio */ }
  }

  async function prepararFiltro() {
    const wrap = $('agRespWrap'), sel = $('agResp');
    if (!verTodos()) { wrap.style.display = 'none'; return; }
    wrap.style.display = '';
    await carregarUsuarios();
    const atual = sel.value || meuEmail();
    sel.innerHTML = '<option value="__todos__">Todos</option>' +
      usuarios.map(u => `<option value="${esc(u.email.toLowerCase())}">${esc(u.nome || u.email)}</option>`).join('');
    sel.value = atual;
    if (sel.value !== atual) sel.value = meuEmail();
  }

  function intervalo() {
    if (visao === 'mes') {
      const primeiro = new Date(ref.getFullYear(), ref.getMonth(), 1);
      const ultimo = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
      const ini = new Date(primeiro); ini.setDate(1 - primeiro.getDay());
      const fim = new Date(ultimo); fim.setDate(ultimo.getDate() + (7 - ultimo.getDay()));
      return { ini, fim };
    }
    const ini = new Date(ref); ini.setHours(0, 0, 0, 0);
    if (visao === 'semana') ini.setDate(ini.getDate() - ini.getDay());
    const fim = new Date(ini); fim.setDate(fim.getDate() + (visao === 'dia' ? 1 : 7));
    return { ini, fim };
  }

  function preencherMesAno() {
    const m = $('agMes'), a = $('agAno');
    if (!m.options.length) m.innerHTML = MESES.map((n, i) => `<option value="${i}">${n}</option>`).join('');
    const anoAtual = new Date().getFullYear();
    const de = Math.min(anoAtual - 2, ref.getFullYear()), ate = Math.max(anoAtual + 5, ref.getFullYear());
    let h = '';
    for (let y = de; y <= ate; y++) h += `<option value="${y}">${y}</option>`;
    if (a.innerHTML !== h) a.innerHTML = h;
    m.value = ref.getMonth();
    a.value = ref.getFullYear();
  }

  async function carregar() {
    const { ini, fim } = intervalo();
    $('agLabel').textContent = visao === 'dia'
      ? ini.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
      : visao === 'mes'
        ? MESES[ref.getMonth()] + ' de ' + ref.getFullYear()
        : 'Semana ' + ini.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' – ' + new Date(fim.getTime() - 86400000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    ['dia', 'semana', 'mes'].forEach(v => $('agV-' + v).classList.toggle('on', visao === v));
    preencherMesAno();

    let q = sb.from('agenda').select('*')
      .gte('inicio', ini.toISOString()).lt('inicio', fim.toISOString()).order('inicio', { ascending: true });
    const filtro = verTodos() ? $('agResp').value : meuEmail();
    if (filtro && filtro !== '__todos__') q = q.eq('responsavel_email', filtro.toLowerCase());
    const { data, error } = await q;
    if (error) { $('agLista').innerHTML = `<div class="msg-erro">❌ ${esc(error.message)}</div>`; return; }
    lista = data || [];
    render(ini, fim);
  }

  const DICA = {
    atraso: 'Atrasado: a hora do compromisso passou e ninguém clicou em nada ainda.',
    andamento: 'Em andamento: alguém já viu o aviso (abriu, fechou ou pediu para lembrar de novo) ou marcou no botão amarelo, mas ainda não concluiu.',
    ok: 'Concluído: o compromisso foi finalizado.',
    futuro: 'Agendado: ainda vai acontecer.'
  };
  const ROT = { ok: 'Concluído', atraso: 'Atrasado', andamento: 'Em andamento', futuro: 'Agendado' };
  // verde = concluido | amarelo = ja interagiu (adiou/abriu/fechou/marcou) e nao concluiu
  // vermelho = passou da hora sem nenhuma acao | azul = ainda vai acontecer
  function estado(it) {
    if (it.status === 'concluido') return 'ok';
    if (it.em_andamento || it.adiado_ate || it.tg_adiado_ate) return 'andamento';
    return new Date(it.inicio).getTime() < Date.now() ? 'atraso' : 'futuro';
  }

  function cardItem(it) {
    const d = new Date(it.inicio), e = estado(it), conc = e === 'ok';
    const lemb = (Array.isArray(it.lembretes) ? it.lembretes : []).slice().sort((a, b) => b - a).map(rotulo).join(', ') || 'sem aviso';
    return `<div class="ag-item ag-s-${e}">
      <div class="ag-hora">${fmtHora(d)}</div>
      <div class="ag-corpo">
        <div class="ag-tit">${esc(it.titulo)}<span class="ag-pill ${e}" title="${DICA[e]}">${ROT[e]}</span></div>
        <div class="ag-meta">${it.cliente ? '👤 ' + esc(it.cliente) + ' · ' : ''}🧑‍💼 ${esc(it.responsavel_nome || it.responsavel_email)}${it.chamado_id ? ' · 📋 #' + it.chamado_id : ''}</div>
        ${it.descricao ? `<div class="ag-desc">${esc(it.descricao)}</div>` : ''}
        <div class="ag-lemb">🔔 ${esc(lemb)}</div>
      </div>
      <div class="ag-acoes">
        ${conc ? '' : `<button title="${it.em_andamento ? 'Tirar de Em andamento' : 'Marcar como Em andamento'}" onclick="AG.andamento(${it.id},${!it.em_andamento})">🟡</button>`}
        <button title="${conc ? 'Reabrir' : 'Concluir'}" onclick="AG.concluir(${it.id},${!conc})">${conc ? '↩️' : '✅'}</button>
        <button title="Editar" onclick="AG.editar(${it.id})">✏️</button>
        <button title="Excluir" onclick="AG.excluir(${it.id})">🗑️</button>
      </div>
    </div>`;
  }

  function renderMes(ini, fim) {
    const mes = ref.getMonth(), hoje = isoDia(new Date());
    let html = '<div class="ag-mes">' + ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(n => `<div class="ag-mes-h">${n}</div>`).join('');
    const cur = new Date(ini);
    while (cur < fim) {
      const k = isoDia(cur);
      const itens = lista.filter(it => isoDia(new Date(it.inicio)) === k);
      html += `<div class="ag-cel${cur.getMonth() !== mes ? ' fora' : ''}${k === hoje ? ' hoje' : ''}" onclick="AG.dia('${k}')">
        <div class="ag-cel-n">${cur.getDate()}</div>
        ${itens.slice(0, 3).map(it => `<div class="ag-chip ag-c-${estado(it)}" title="${esc(it.titulo)} — ${DICA[estado(it)]}" onclick="event.stopPropagation();AG.editar(${it.id})">${fmtHora(new Date(it.inicio))} ${esc(it.titulo)}</div>`).join('')}
        ${itens.length > 3 ? `<div class="ag-mais">+${itens.length - 3} mais</div>` : ''}
      </div>`;
      cur.setDate(cur.getDate() + 1);
    }
    $('agLista').innerHTML = html + '</div>';
  }

  function render(ini, fim) {
    if (visao === 'mes') return renderMes(ini, fim);
    const box = $('agLista');
    if (visao === 'dia') {
      box.innerHTML = lista.length ? lista.map(cardItem).join('')
        : '<div style="text-align:center;padding:36px;color:var(--text2);"><div style="font-size:2.5em;opacity:.3;">📆</div><p>Nenhum compromisso neste dia.</p></div>';
      return;
    }
    const hoje = isoDia(new Date());
    let html = '<div class="ag-semana">';
    for (let i = 0; i < 7; i++) {
      const d = new Date(ini); d.setDate(d.getDate() + i);
      const itens = lista.filter(it => isoDia(new Date(it.inicio)) === isoDia(d));
      html += `<div class="ag-col${isoDia(d) === hoje ? ' hoje' : ''}">
        <div class="ag-col-h">${d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</div>
        ${itens.map(cardItem).join('') || '<div style="text-align:center;color:var(--text2);font-size:.8em;padding:10px;">—</div>'}
      </div>`;
    }
    box.innerHTML = html + '</div>';
  }

  /* ------------------------------ MODAL ------------------------------ */
  function renderLemb() {
    const todos = [...new Set([...PRESETS.map(p => p.m), ...customLemb])].sort((a, b) => b - a);
    $('agLembBox').innerHTML = todos.map(m =>
      `<label class="ag-chk"><input type="checkbox" ${selLemb.has(m) ? 'checked' : ''} onchange="AG.togLemb(${m},this.checked)"> ${rotulo(m)}</label>`).join('');
  }

  async function montarRespSel(valor) {
    const s = $('agRespSel');
    if (verTodos()) {
      await carregarUsuarios();
      s.innerHTML = usuarios.map(u => `<option value="${esc(u.email.toLowerCase())}">${esc(u.nome || u.email)}</option>`).join('');
      s.disabled = false;
    } else {
      s.innerHTML = `<option value="${esc(meuEmail())}">${esc(meuNome())}</option>`;
      s.disabled = true;
    }
    const v = (valor || meuEmail()).toLowerCase();
    if (![...s.options].some(o => o.value === v)) s.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`);
    s.value = v;
  }

  async function abrirModal(it) {
    editId = it ? it.id : null;
    $('agMsg').innerHTML = '';
    $('agCliDropdown').classList.remove('show');
    $('agModalTitulo').textContent = it ? '✏️ Editar compromisso' : '📆 Novo compromisso';
    selLemb = new Set(); customLemb = new Set();
    if (it) {
      const d = new Date(it.inicio);
      $('agTitulo').value = it.titulo || '';
      $('agData').value = isoDia(d);
      $('agHora').value = fmtHora(d);
      $('agCliente').value = it.cliente || '';
      $('agChamado').value = it.chamado_id || '';
      $('agDesc').value = it.descricao || '';
      (Array.isArray(it.lembretes) ? it.lembretes : []).forEach(m => { selLemb.add(m); if (!PRESETS.some(p => p.m === m)) customLemb.add(m); });
      await montarRespSel(it.responsavel_email);
    } else {
      const h = new Date(); h.setHours(h.getHours() + 1, 0, 0, 0);
      $('agTitulo').value = ''; $('agCliente').value = ''; $('agChamado').value = ''; $('agDesc').value = '';
      $('agData').value = isoDia(ref); $('agHora').value = fmtHora(h);
      selLemb = new Set([60, 0]);
      await montarRespSel(verTodos() && $('agResp').value && $('agResp').value !== '__todos__' ? $('agResp').value : meuEmail());
    }
    renderLemb();
    $('agModal').classList.add('active');
  }

  async function salvar() {
    const btn = $('agBtnSalvar');
    if (btn.disabled) return;
    const titulo = $('agTitulo').value.trim(), data = $('agData').value, hora = $('agHora').value;
    if (!titulo || !data || !hora) { $('agMsg').innerHTML = '<div class="msg-erro">Preencha título, data e hora.</div>'; return; }
    const inicio = new Date(data + 'T' + hora);
    if (isNaN(inicio.getTime())) { $('agMsg').innerHTML = '<div class="msg-erro">Data ou hora inválida.</div>'; return; }
    const lembretes = [...selLemb].sort((a, b) => b - a);
    // lembretes cujo horario ja passou nao disparam de novo (evita aviso imediato ao salvar)
    const agora = Date.now();
    const passados = lembretes.filter(m => inicio.getTime() - m * 60000 <= agora);
    const sel = $('agRespSel');
    const payload = {
      titulo,
      descricao: $('agDesc').value.trim() || null,
      inicio: inicio.toISOString(),
      cliente: $('agCliente').value.trim() || null,
      chamado_id: parseInt($('agChamado').value) || null,
      responsavel_email: sel.value.toLowerCase(),
      responsavel_nome: sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : sel.value,
      lembretes, avisos_disparados: passados, adiado_ate: null,
      tg_disparados: passados, tg_adiado_ate: null
    };
    btn.disabled = true;
    try {
      let error;
      if (editId) ({ error } = await sb.from('agenda').update(payload).eq('id', editId));
      else ({ error } = await sb.from('agenda').insert(Object.assign(payload, {
        status: 'pendente', criado_por_email: meuEmail(), criado_por_nome: meuNome()
      })));
      if (error) { $('agMsg').innerHTML = `<div class="msg-erro">❌ ${esc(error.message)}</div>`; return; }
      try { app.registrarAuditoria(editId ? 'Editou compromisso' : 'Criou compromisso', titulo); } catch (e) { }
      fecharModal();
      ref = new Date(inicio);
      carregar();
    } finally { btn.disabled = false; }
  }

  function fecharModal() { $('agModal').classList.remove('active'); $('agCliDropdown').classList.remove('show'); }

  async function buscarPorId(id) {
    const f = lista.find(x => x.id === id);
    if (f) return f;
    const { data } = await sb.from('agenda').select('*').eq('id', id).single();
    return data;
  }

  /* ------------------------------ ACOES ------------------------------ */
  async function concluir(id, concluir) {
    const it = await buscarPorId(id);
    if (!it) return;
    const upd = concluir
      ? { status: 'concluido', concluido_em: new Date().toISOString() }
      : { status: 'pendente', concluido_em: null, adiado_ate: null, em_andamento: false, avisos_disparados: passadosDe(it), tg_disparados: passadosDe(it), tg_adiado_ate: null };
    const { error } = await sb.from('agenda').update(upd).eq('id', id);
    if (error) return alert('Erro: ' + error.message);
    removerToast(id);
    if (!$('agendaSection').classList.contains('hidden')) carregar();
  }

  function passadosDe(it) {
    const ini = new Date(it.inicio).getTime(), agora = Date.now();
    return (Array.isArray(it.lembretes) ? it.lembretes : []).filter(m => ini - m * 60000 <= agora);
  }

  async function excluir(id) {
    if (!confirm('Excluir este compromisso?')) return;
    const { error } = await sb.from('agenda').delete().eq('id', id);
    if (error) return alert('Erro: ' + error.message);
    removerToast(id);
    carregar();
  }

  async function adiar(id) {
    const m = parseInt($('agSn' + id).value);
    const { error } = await sb.from('agenda').update({ adiado_ate: new Date(Date.now() + m * 60000).toISOString(), em_andamento: true }).eq('id', id);
    if (error) return alert('Erro: ' + error.message);
    removerToast(id);
  }

  /* ------------------------------ ALERTAS ------------------------------ */
  function bip() {
    if (localStorage.getItem('agendaSom') === 'false') return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      const ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.frequency.value = 880; g.gain.value = 0.15;
      o.start(); o.stop(ctx.currentTime + 0.25);
      setTimeout(() => ctx.close(), 500);
    } catch (e) { }
  }

  function notificarNavegador(it) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      const n = new Notification('⏰ ' + it.titulo, {
        body: fmtDataHora(new Date(it.inicio)) + (it.cliente ? ' · ' + it.cliente : ''),
        tag: 'agenda-' + it.id
      });
      n.onclick = () => { window.focus(); n.close(); };
    } catch (e) { }
  }

  function mostrarToast(it) {
    const el = document.createElement('div');
    el.className = 'ag-toast';
    el.innerHTML = `
      <div class="ag-toast-h">⏰ ${esc(it.titulo)}</div>
      <div>${fmtDataHora(new Date(it.inicio))} · ${relativo(new Date(it.inicio).getTime())}</div>
      ${it.cliente ? `<div style="color:var(--text2);">👤 ${esc(it.cliente)}</div>` : ''}
      <div class="ag-toast-a">
        <button class="vd" onclick="AG.concluir(${it.id},true)">✅ Concluir</button>
        <button onclick="AG.abrir(${it.id})">📂 Abrir</button>
        <button class="cz" onclick="AG.fecharToast(${it.id})">✕ Fechar</button>
      </div>
      <div class="ag-toast-s">
        <span>Lembrar de novo em</span>
        <select id="agSn${it.id}">${SNOOZES.map(s => `<option value="${s.m}">${s.t}</option>`).join('')}</select>
        <button onclick="AG.adiar(${it.id})">⏰</button>
      </div>`;
    $('agToasts').appendChild(el);
    toasts.set(it.id, el);
    bip();
    notificarNavegador(it);
  }

  function removerToast(id) {
    const el = toasts.get(id);
    if (el) { el.remove(); toasts.delete(id); }
  }

  function devido(it, agora) {
    const ini = new Date(it.inicio).getTime();
    const lemb = Array.isArray(it.lembretes) ? it.lembretes : [];
    const disp = Array.isArray(it.avisos_disparados) ? it.avisos_disparados : [];
    if (it.adiado_ate) {
      if (agora < new Date(it.adiado_ate).getTime()) return null;
      return { adiado: true, disparados: disp };
    }
    const pend = lemb.filter(m => ini - m * 60000 <= agora && !disp.includes(m));
    return pend.length ? { adiado: false, disparados: disp.concat(pend) } : null;
  }

  async function verificar() {
    if (!app.usuarioAtual || !podeAgenda()) return;
    const eu = meuEmail();
    if (eu !== ultimoUsuario) { // trocou de usuario: limpa avisos na tela
      $('agToasts').innerHTML = ''; toasts.clear(); ultimoUsuario = eu;
    }
    try {
      const desde = new Date(Date.now() - 24 * 3600000).toISOString();
      const { data, error } = await sb.from('agenda').select('*')
        .eq('responsavel_email', eu).eq('status', 'pendente').gte('inicio', desde);
      if (error || !data) return;
      const ativos = new Set(data.map(x => x.id));
      [...toasts.keys()].forEach(id => { if (!ativos.has(id)) removerToast(id); }); // concluido em outro lugar
      const agora = Date.now();
      for (const it of data) {
        if (toasts.has(it.id)) continue;
        const d = devido(it, agora);
        if (!d) continue;
        const upd = { avisos_disparados: d.disparados };
        if (d.adiado) upd.adiado_ate = null;
        await sb.from('agenda').update(upd).eq('id', it.id);
        mostrarToast(it);
      }
    } catch (e) { console.error('Agenda:', e); }
  }

  function atualizarBtnNotif() {
    const b = $('agBtnNotif');
    if (!('Notification' in window)) { b.style.display = 'none'; return; }
    if (Notification.permission === 'granted') { b.textContent = '🔔 Notificações ativas'; b.disabled = true; }
    else if (Notification.permission === 'denied') { b.textContent = '🔕 Bloqueadas no navegador'; b.disabled = true; }
    else { b.textContent = '🔔 Ativar notificações'; b.disabled = false; }
  }

  async function setAndamento(id, on) {
    const { error } = await sb.from('agenda').update({ em_andamento: on }).eq('id', id);
    if (error) { console.error('Agenda:', error.message); return false; }
    if ($('agendaSection') && !$('agendaSection').classList.contains('hidden')) carregar();
    return true;
  }

  /* ------------------------------ IMPRESSAO / RELATORIO ------------------------------ */
  function htmlRelatorio(titulo, rows) {
    const empresa = ($('nomeEmpresa') && $('nomeEmpresa').innerText) || '';
    const c = { ok: 0, atraso: 0, andamento: 0, futuro: 0 };
    rows.forEach(r => c[estado(r)]++);
    const linhas = rows.map(it => {
      const d = new Date(it.inicio), e = estado(it);
      return `<tr><td>${d.toLocaleDateString('pt-BR')} ${fmtHora(d)}</td><td><strong>${esc(it.titulo)}</strong></td><td>${esc(it.cliente || '—')}</td><td>${esc(it.responsavel_nome || it.responsavel_email)}</td><td><span class="p ${e}">${ROT[e]}</span></td><td>${esc(it.descricao || '')}</td></tr>`;
    }).join('');
    return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${esc(titulo)}</title><style>
      *{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      body{font-family:Arial,sans-serif;padding:28px;color:#333}
      h1{color:#2563eb;margin-bottom:4px}
      p{color:#666;font-size:13px;margin-bottom:8px}
      .res{margin-bottom:16px;font-size:12px}
      table{width:100%;border-collapse:collapse}
      th,td{padding:8px;border-bottom:1px solid #ddd;font-size:12px;text-align:left;vertical-align:top}
      th{background:#2563eb;color:#fff}
      .p{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}
      .p.ok{background:#dcfce7;color:#166534}.p.atraso{background:#fee2e2;color:#991b1b}
      .p.andamento{background:#fef3c7;color:#92400e}.p.futuro{background:#dbeafe;color:#1e40af}
    </style></head><body>
      <h1>${esc(empresa)}</h1>
      <p>${esc(titulo)} — emitido em ${new Date().toLocaleDateString('pt-BR')}</p>
      <p class="res">Total: ${rows.length} · Atrasados: ${c.atraso} · Em andamento: ${c.andamento} · Concluídos: ${c.ok} · Agendados: ${c.futuro}</p>
      <table><thead><tr><th>Data/Hora</th><th>Título</th><th>Cliente</th><th>Responsável</th><th>Situação</th><th>Observações</th></tr></thead><tbody>${linhas}</tbody></table>
    </body></html>`;
  }

  function abrirImpressao(html) {
    const w = window.open('', '', 'width=1100,height=800');
    if (!w) { alert('Permita pop-ups no navegador para imprimir.'); return; }
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(() => w.print(), 300);
  }

  function imprimirTela() {
    if (!lista.length) { alert('Não há compromissos neste período para imprimir.'); return; }
    abrirImpressao(htmlRelatorio('Agenda — ' + $('agLabel').textContent, lista));
  }

  let relDados = [];

  function injetarRelatorio() {
    const ref0 = $('rel-tab-btn-financeiro');
    if (!ref0) return;
    const btn = document.createElement('button');
    btn.id = 'rel-tab-btn-agenda';
    btn.setAttribute('style', 'padding:10px 18px;border:none;background:none;font-size:0.88em;font-family:inherit;font-weight:600;color:var(--text2);border-bottom:3px solid transparent;margin-bottom:-2px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;');
    btn.innerHTML = '📆 Agenda';
    btn.onclick = () => window.relMudarAba('agenda', btn);
    ref0.parentElement.appendChild(btn);

    $('rel-tab-financeiro').insertAdjacentHTML('afterend', `
    <div id="rel-tab-agenda" style="display:none;">
      <div class="filtros-box section">
        <h2>Filtros — Agenda</h2>
        <div class="form-grid">
          <div class="form-group"><label>De</label><input id="relAg-de" type="date"></div>
          <div class="form-group"><label>Até</label><input id="relAg-ate" type="date"></div>
          <div class="form-group"><label>Responsável</label><select id="relAg-resp"></select></div>
          <div class="form-group">
            <label>Cliente</label>
            <div class="cliente-search-wrap" id="relAgClienteWrap">
              <input id="relAg-cliente" type="text" placeholder="🔍 Digite o nome ou CNPJ do cliente..." autocomplete="off" oninput="buscarClientesRicoFiltro('relAg-cliente','relAgListaClientes')">
              <div class="cliente-dropdown" id="relAgListaClientes"></div>
            </div>
          </div>
          <div class="form-group"><label>Situação</label>
            <select id="relAg-status"><option value="">Todas</option><option value="atraso">🔴 Atrasado</option><option value="andamento">🟡 Em andamento</option><option value="ok">🟢 Concluído</option><option value="futuro">🔵 Agendado</option></select>
          </div>
        </div>
        <div class="btn-toolbar" style="justify-content:center;margin-top:10px;">
          <button class="btn btn-primary" onclick="AG.relFiltrar()">🔍 Filtrar</button>
          <button class="btn btn-success" onclick="AG.relImprimir()">🖨️ Imprimir</button>
          <button class="btn btn-info" onclick="AG.relCSV()">📥 Exportar CSV</button>
          <button class="btn" style="background:var(--border);color:var(--text);" onclick="AG.relLimpar()">🧹 Limpar</button>
        </div>
      </div>
      <div class="section">
        <div id="relAg-info" style="font-size:0.85em;color:var(--text2);margin-bottom:12px;display:none;"></div>
        <div class="tabela-scroll">
          <table>
            <thead><tr><th>Data/Hora</th><th>Título</th><th>Cliente</th><th>Responsável</th><th>Situação</th><th>Observações</th></tr></thead>
            <tbody id="relAg-tbody"><tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text2);">Use os filtros para pesquisar</td></tr></tbody>
          </table>
        </div>
      </div>
    </div>`);

    const orig = window.relMudarAba;
    window.relMudarAba = function (aba, b) {
      orig(aba, b);
      const on = aba === 'agenda';
      $('rel-tab-agenda').style.display = on ? 'block' : 'none';
      const bt = $('rel-tab-btn-agenda');
      bt.style.color = on ? 'var(--primary)' : 'var(--text2)';
      bt.style.borderBottom = on ? '3px solid var(--primary)' : '3px solid transparent';
      if (on) relPrepararAgenda();
    };
  }

  document.addEventListener('click', e => {
    [['relAgClienteWrap', 'relAgListaClientes'], [null, 'agCliDropdown']].forEach(([wrapId, ddId]) => {
      const dd = $(ddId);
      if (!dd) return;
      const wrap = wrapId ? $(wrapId) : dd.parentElement;
      if (wrap && !wrap.contains(e.target)) dd.classList.remove('show');
    });
  });

  async function relPrepararAgenda() {
    if (!$('relAg-de').value) {
      const h = new Date();
      $('relAg-de').value = isoDia(new Date(h.getFullYear(), h.getMonth(), 1));
      $('relAg-ate').value = isoDia(new Date(h.getFullYear(), h.getMonth() + 1, 0));
    }
    const sel = $('relAg-resp'), atual = sel.value;
    if (verTodos()) {
      await carregarUsuarios();
      sel.innerHTML = '<option value="__todos__">Todos</option>' +
        usuarios.map(u => `<option value="${esc(u.email.toLowerCase())}">${esc(u.nome || u.email)}</option>`).join('');
      sel.value = atual || '__todos__';
    } else {
      sel.innerHTML = `<option value="${esc(meuEmail())}">${esc(meuNome())}</option>`;
    }
  }

  async function relFiltrar() {
    const de = $('relAg-de').value, ate = $('relAg-ate').value;
    let q = sb.from('agenda').select('*').order('inicio', { ascending: true });
    if (de) q = q.gte('inicio', new Date(de + 'T00:00:00').toISOString());
    if (ate) { const f = new Date(ate + 'T00:00:00'); f.setDate(f.getDate() + 1); q = q.lt('inicio', f.toISOString()); }
    const resp = verTodos() ? $('relAg-resp').value : meuEmail();
    if (resp && resp !== '__todos__') q = q.eq('responsavel_email', resp.toLowerCase());
    const cli = $('relAg-cliente').value.trim();
    if (cli) q = q.ilike('cliente', '%' + cli + '%');
    const { data, error } = await q;
    if (error) { alert('Erro: ' + error.message); return; }
    const st = $('relAg-status').value;
    relDados = (data || []).filter(it => !st || estado(it) === st);
    const tb = $('relAg-tbody'), info = $('relAg-info');
    info.style.display = 'block';
    info.textContent = `🔍 ${relDados.length} compromisso(s) encontrado(s)`;
    if (!relDados.length) { tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text2);">Nenhum resultado</td></tr>'; return; }
    tb.innerHTML = relDados.map(it => {
      const d = new Date(it.inicio), e = estado(it);
      return `<tr><td>${d.toLocaleDateString('pt-BR')} ${fmtHora(d)}</td><td><strong>${esc(it.titulo)}</strong></td><td>${esc(it.cliente || '—')}</td><td>${esc(it.responsavel_nome || it.responsavel_email)}</td><td><span class="ag-pill ${e}" style="margin-left:0;" title="${DICA[e]}">${ROT[e]}</span></td><td style="font-size:.85em;color:var(--text2);white-space:pre-wrap;">${esc(it.descricao || '')}</td></tr>`;
    }).join('');
  }

  function relImprimir() {
    if (!relDados.length) { alert('Faça uma busca primeiro!'); return; }
    abrirImpressao(htmlRelatorio('Relatório da Agenda', relDados));
  }

  function relCSV() {
    if (!relDados.length) { alert('Faça uma busca primeiro!'); return; }
    let csv = 'Data;Hora;Título;Cliente;Responsável;Situação;Observações\n';
    relDados.forEach(it => {
      const d = new Date(it.inicio);
      csv += [d.toLocaleDateString('pt-BR'), fmtHora(d), it.titulo, it.cliente || '', it.responsavel_nome || it.responsavel_email, ROT[estado(it)], it.descricao || '']
        .map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';') + '\n';
    });
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'agenda.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function relLimpar() {
    ['relAg-de', 'relAg-ate', 'relAg-cliente'].forEach(id => $(id).value = '');
    $('relAg-status').value = '';
    relDados = [];
    $('relAg-info').style.display = 'none';
    $('relAg-tbody').innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text2);">Use os filtros para pesquisar</td></tr>';
    relPrepararAgenda();
  }

  /* ------------------------------ TELEGRAM ------------------------------ */
  async function atualizarTg() {
    const b = $('agBtnTg');
    try {
      const { data } = await sb.from('agenda_telegram').select('email').eq('email', meuEmail()).maybeSingle();
      tgVinculado = !!data;
    } catch (e) { }
    b.textContent = tgVinculado ? '✈️ Telegram vinculado ✓' : '✈️ Vincular Telegram';
    if (tgVinculado) $('agTgModal').classList.remove('active');
    return tgVinculado;
  }

  function codigoAleatorio() {
    const a = new Uint8Array(12);
    crypto.getRandomValues(a);
    return Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
  }

  async function telegram() {
    if (tgVinculado) {
      if (!confirm('Desvincular o Telegram desta conta? Você deixará de receber os avisos por lá.')) return;
      const { error } = await sb.from('agenda_telegram').delete().eq('email', meuEmail());
      if (error) return alert('Erro: ' + error.message);
      await atualizarTg();
      return;
    }
    const codigo = codigoAleatorio();
    const { error } = await sb.from('agenda_telegram_codigos').insert({
      codigo, email: meuEmail(), expira_em: new Date(Date.now() + 15 * 60000).toISOString()
    });
    if (error) return alert('Erro: ' + error.message);
    $('agTgLink').href = 'https://t.me/' + TG_BOT + '?start=' + codigo;
    $('agTgCmd').textContent = '/start ' + codigo;
    $('agTgBot').textContent = '@' + TG_BOT;
    $('agTgModal').classList.add('active');
    clearInterval(tgPoll);
    let n = 0;
    tgPoll = setInterval(async () => { n++; if (await atualizarTg() || n > 100) clearInterval(tgPoll); }, 3000);
  }

  /* ------------------------------ ABRIR ABA ------------------------------ */
  // le as permissoes direto do banco (evita precisar sair e entrar de novo)
  async function atualizarPermissoes() {
    try {
      const { data } = await sb.from('usuarios').select('permissoes').eq('email', app.usuarioAtual.email).single();
      if (data && data.permissoes) app.salvarPermissoes(JSON.parse(data.permissoes));
    } catch (e) { }
  }

  function abrirAgenda(botao) {
    if (!podeAgenda()) { alert('❌ Sem permissão para Agenda'); return; }
    document.querySelectorAll('main section').forEach(s => s.classList.add('hidden'));
    document.querySelectorAll('.topbar-row2 nav button').forEach(b => b.classList.remove('active'));
    $('agendaSection').classList.remove('hidden');
    botao.classList.add('active');
    $('sidebar').classList.remove('open');
    $('agSom').checked = localStorage.getItem('agendaSom') !== 'false';
    atualizarBtnNotif();
    atualizarPermissoes().then(() => { atualizarTg(); return prepararFiltro(); }).then(carregar);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }

  /* ------------------------------ PERMISSOES ------------------------------ */
  function integrarPermissoes() {
    // esconde/mostra o botao conforme permissao
    const orig = app.mostrarAbasPermitidas.bind(app);
    app.mostrarAbasPermitidas = function (p) {
      orig(p);
      $('nav-btn-agenda').style.display = p.agenda === false ? 'none' : 'flex';
    };

    // checkboxes no modal de usuario
    const ultimo = $('permFinanceiro').parentElement;
    ultimo.style.borderBottom = '1px solid var(--border)';
    const item = (id, txt, checked, borda) => `
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;${borda ? 'border-bottom:1px solid var(--border);' : ''}">
        <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--primary);flex-shrink:0;">
        <label for="${id}" style="cursor:pointer;font-weight:500;font-size:0.95em;margin:0;">${txt}</label>
      </div>`;
    ultimo.insertAdjacentHTML('afterend',
      item('permAgenda', '📆 Agenda', true, true) + item('permAgendaTodos', '👥 Ver agenda de todos', false, false));

    const merge = async (filtroCol, filtroVal) => {
      try {
        const { data } = await sb.from('usuarios').select('id,permissoes').eq(filtroCol, filtroVal).single();
        if (!data) return;
        const p = data.permissoes ? JSON.parse(data.permissoes) : {};
        p.agenda = $('permAgenda').checked;
        p.agendaTodos = $('permAgendaTodos').checked;
        await sb.from('usuarios').update({ permissoes: JSON.stringify(p) }).eq('id', data.id);
      } catch (e) { console.error('Agenda perms:', e); }
    };

    const oAbrir = app.abrirModalNovoUsuario.bind(app);
    app.abrirModalNovoUsuario = function () {
      oAbrir();
      $('permAgenda').checked = true;
      $('permAgendaTodos').checked = false;
    };

    const oEditar = app.editarPermissoes.bind(app);
    app.editarPermissoes = async function (id, nome) {
      await oEditar(id, nome);
      try {
        const { data } = await sb.from('usuarios').select('permissoes').eq('id', id).single();
        const p = data && data.permissoes ? JSON.parse(data.permissoes) : {};
        $('permAgenda').checked = p.agenda !== false;
        $('permAgendaTodos').checked = p.agendaTodos === true;
      } catch (e) { }
    };

    const oSalvar = app.salvarEdicaoUsuario.bind(app);
    app.salvarEdicaoUsuario = async function (id) {
      await oSalvar(id);
      await merge('id', id);
    };

    const oCriar = app.criarNovoUsuario.bind(app);
    app.criarNovoUsuario = async function () {
      const email = $('novoUsuarioEmail').value.trim();
      await oCriar();
      if (email) await merge('email', email);
    };
  }

  /* ------------------------------ API GLOBAL ------------------------------ */
  window.AG = {
    carregar,
    novo: () => abrirModal(null),
    editar: async id => { const it = await buscarPorId(id); if (it) abrirModal(it); },
    abrir: async id => { setAndamento(id, true); const it = await buscarPorId(id); if (it) abrirModal(it); },
    fecharModal, salvar, concluir, excluir, adiar,
    fecharToast: id => { setAndamento(id, true); removerToast(id); },
    nav: dir => {
      if (visao === 'mes') ref = new Date(ref.getFullYear(), ref.getMonth() + dir, 1);
      else ref.setDate(ref.getDate() + dir * (visao === 'dia' ? 1 : 7));
      carregar();
    },
    hoje: () => { ref = new Date(); carregar(); },
    setVisao: v => {
      const agora = new Date();
      if (v !== 'mes' && visao === 'mes' && ref.getMonth() === agora.getMonth() && ref.getFullYear() === agora.getFullYear()) ref = agora;
      visao = v; carregar();
    },
    irPara: () => {
      const a = parseInt($('agAno').value), m = parseInt($('agMes').value);
      const dias = new Date(a, m + 1, 0).getDate();
      ref = new Date(a, m, Math.min(ref.getDate(), dias));
      carregar();
    },
    dia: k => { const [y, m, d] = k.split('-').map(Number); ref = new Date(y, m - 1, d); visao = 'dia'; carregar(); },
    copiarTg: () => { try { navigator.clipboard.writeText($('agTgCmd').textContent); } catch (e) { } },
    fecharTg: () => { $('agTgModal').classList.remove('active'); clearInterval(tgPoll); },
    togLemb: (m, on) => { on ? selLemb.add(m) : selLemb.delete(m); },
    addLemb: () => {
      const n = parseInt($('agLembNum').value), un = parseInt($('agLembUn').value);
      if (!n || n < 1) return;
      const m = n * un;
      customLemb.add(m); selLemb.add(m);
      $('agLembNum').value = '';
      renderLemb();
    },
    telegram,
    ajuda: () => { const a = $('agAjuda'); a.style.display = a.style.display === 'none' ? 'grid' : 'none'; },
    andamento: (id, on) => setAndamento(id, on),
    imprimir: imprimirTela,
    relFiltrar, relImprimir, relCSV, relLimpar,
    somToggle: on => localStorage.setItem('agendaSom', on),
    ativarNotif: async () => { try { await Notification.requestPermission(); } catch (e) { } atualizarBtnNotif(); }
  };

  /* ------------------------------ INICIO ------------------------------ */
  injetarCSS();
  injetarHTML();
  injetarRelatorio();
  integrarPermissoes();
  setTimeout(verificar, 4000);
  setInterval(verificar, POLL_MS);
})();
