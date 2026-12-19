/* ForgeMenu - painel do restaurante. Autor: Lucas da Conceição */
(function(){
  'use strict';
  const FM = window.FM, U = FM.U, api = FM.api;
  const $ = id => document.getElementById(id);
  const FINAL = ['entregue', 'cancelado'];
  if(FM.qs.has('embed')) document.body.classList.add('embed');

  let user = null, neg = null, cats = [], itens = [], pedidos = [];
  let aba = 'pedidos', colM = 'novo', som = true, unsub = null, relPer = 7, naoLidos = 0, conhecidos = new Set();
  const tituloBase = 'Painel | ' + (FM.cfg.produto || 'ForgeMenu');
  const hue = s => { let h = 0; for(const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const LOGO = '<svg viewBox="0 0 32 32"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6a2b"/><stop offset="1" stop-color="#ffb020"/></linearGradient></defs><rect width="32" height="32" rx="9" fill="url(#lg)"/><path d="M7 20a9 9 0 0 1 18 0z" fill="#1a0d05"/><rect x="5" y="21.5" width="22" height="2.6" rx="1.3" fill="#1a0d05"/><circle cx="16" cy="9.4" r="1.7" fill="#1a0d05"/></svg>';

  /* ---------------- som e avisos ---------------- */
  let actx = null;
  function audio(){ try{ actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if(actx.state === 'suspended') actx.resume(); return actx; }catch(e){ return null; } }
  function bip(freq, t0, dur){
    const a = audio(); if(!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.28, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + .05);
  }
  function tocar(){ if(!som) return; [[880, 0], [1175, .18], [880, .5], [1175, .68]].forEach(([f, t]) => bip(f, t, .22)); }
  addEventListener('pointerdown', () => audio(), { once:true });
  window.FMPainel = { ativarSom(){ som = true; audio(); tocar(); topo(); } };
  function piscarTitulo(){
    naoLidos++; document.title = `(${naoLidos}) 🔔 Novo pedido! | ${FM.cfg.produto || 'ForgeMenu'}`;
  }
  const zerarTitulo = () => { naoLidos = 0; document.title = tituloBase; };
  addEventListener('focus', zerarTitulo);
  document.addEventListener('visibilitychange', () => { if(!document.hidden) zerarTitulo(); });

  /* ---------------- modais simples ---------------- */
  function modal(html, largo){
    $('host').innerHTML = `<div class="sheet-wrap" id="sw"><div class="sheet" style="${largo ? 'max-width:660px' : ''}" role="dialog" aria-modal="true"><button class="sx" id="sx" aria-label="Fechar">×</button>${html}</div></div>`;
    document.body.classList.add('lock');
    $('sx').onclick = fecharModal;
    $('sw').addEventListener('mousedown', e => { if(e.target.id === 'sw') fecharModal(); });
  }
  function fecharModal(){ $('host').innerHTML = ''; document.body.classList.remove('lock'); }
  addEventListener('keydown', e => { if(e.key === 'Escape' && $('host').innerHTML) fecharModal(); });
  function pedirTexto(titulo, valor, rotulo){
    return new Promise(ok => {
      modal(`<div class="sbody"><h2 class="sh-t" style="font-size:1.3rem;margin-bottom:14px;padding-right:40px">${U.esc(titulo)}</h2><label class="field"><span>${U.esc(rotulo || 'Nome')}</span><input id="ptx" maxlength="60" value="${U.esc(valor || '')}"></label></div><div class="sfoot"><button class="btn ghost" id="pcan">Cancelar</button><button class="btn primary full" id="pok">Salvar</button></div>`);
      const i = $('ptx'); i.focus(); i.select();
      const fim = v => { fecharModal(); ok(v); };
      $('pok').onclick = () => fim(i.value.trim() || null); $('pcan').onclick = () => fim(null);
      i.addEventListener('keydown', e => { if(e.key === 'Enter') fim(i.value.trim() || null); });
    });
  }
  function confirmar(msg, rotulo){
    return new Promise(ok => {
      modal(`<div class="sbody"><h2 style="font-size:1.3rem;margin-bottom:10px;padding-right:40px">Tem certeza?</h2><p class="muted">${U.esc(msg)}</p></div><div class="sfoot"><button class="btn ghost" id="ccan">Cancelar</button><button class="btn danger full" id="cok">${U.esc(rotulo || 'Confirmar')}</button></div>`);
      $('cok').onclick = () => { fecharModal(); ok(true); }; $('ccan').onclick = () => { fecharModal(); ok(false); };
    });
  }

  /* ---------------- entrada: login / cadastro / onboarding ---------------- */
  function msgFatal(e){ $('app').innerHTML = `<div class="auth"><div class="auth-card"><div class="logo"><img src="logo-full.png" alt="ForgeMenu"></div><h1>Algo deu errado</h1><p>${U.esc(e && e.message || e)}</p><button class="btn primary full" onclick="location.reload()">Tentar de novo</button></div></div>`; }
  async function iniciar(){
    try{
      user = await api.sessao().catch(() => null);
      if(!user) return viewAuth('entrar');
      neg = await api.meuNegocio();
      if(!neg) return viewOnboarding();
      await carregarTudo(); montar();
    }catch(e){ msgFatal(e); }
  }
  function viewAuth(modo){
    const cad = modo === 'cadastrar';
    $('app').innerHTML = `<div class="auth"><form class="auth-card" id="fa" novalidate>
      <div class="logo"><img src="logo-full.png" alt="ForgeMenu"></div>
      <h1>${cad ? 'Crie a sua conta' : 'Entre no painel'}</h1>
      <p>${cad ? 'Em poucos minutos o seu cardápio digital está no ar.' : 'Gerencie pedidos e cardápio em tempo real.'}</p>
      <label class="field"><span>E-mail</span><input id="ae" type="email" autocomplete="email"></label>
      <label class="field"><span>Senha</span><input id="as" type="password" autocomplete="${cad ? 'new-password' : 'current-password'}"></label>
      <p class="err" id="aerr" role="alert"></p>
      <button class="btn primary full" id="abtn" type="submit">${cad ? 'Criar conta' : 'Entrar'}</button>
      <div class="sep">ou</div>
      <button class="btn ghost full" type="button" id="atroca">${cad ? 'Já tenho conta' : 'Criar uma conta'}</button>
      <a class="btn ghost full" style="margin-top:10px" href="painel.html?demo=1">Experimentar a demonstração</a>
    </form></div>`;
    $('atroca').onclick = () => viewAuth(cad ? 'entrar' : 'cadastrar');
    $('fa').addEventListener('submit', async e => {
      e.preventDefault();
      const em = $('ae').value.trim(), se = $('as').value;
      if(!/^\S+@\S+\.\S+$/.test(em) || se.length < 6) return $('aerr').textContent = 'Informe um e-mail válido e senha com 6+ caracteres.';
      $('abtn').disabled = true; $('aerr').textContent = '';
      try{
        if(cad){ const u = await api.cadastrar(em, se); if(!u){ viewAuth('entrar'); return U.toast('Conta criada! Confirme o e-mail e entre.'); } }
        else await api.entrar(em, se);
        iniciar();
      }catch(err){ $('aerr').textContent = err.message; $('abtn').disabled = false; }
    });
  }
  function viewOnboarding(){
    $('app').innerHTML = `<div class="auth"><form class="auth-card" id="fo" novalidate>
      <div class="logo"><img src="logo-full.png" alt="ForgeMenu"></div>
      <h1>Vamos criar o seu cardápio</h1><p>Só precisamos de três informações para começar.</p>
      <label class="field"><span>Nome do estabelecimento</span><input id="on" placeholder="Ex.: Pizzaria do Zé" maxlength="60"></label>
      <label class="field"><span>WhatsApp (com DDD)</span><input id="ow" inputmode="tel" placeholder="(00) 00000-0000"></label>
      <label class="field"><span>Cidade</span><input id="oc" maxlength="15" placeholder="Ex.: Ourinhos"></label>
      <p class="err" id="oerr" role="alert"></p>
      <button class="btn primary full" type="submit" data-ex="1">Criar com cardápio de exemplo</button>
      <button class="btn ghost full" style="margin-top:10px" type="submit" data-ex="0">Criar do zero</button>
    </form></div>`;
    $('ow').addEventListener('input', e => e.target.value = U.mask(e.target.value));
    let ex = true;
    $('fo').querySelectorAll('button[type=submit]').forEach(b => b.addEventListener('click', () => { ex = b.dataset.ex === '1'; }));
    $('fo').addEventListener('submit', async e => {
      e.preventDefault();
      const nome = $('on').value.trim(), wa = $('ow').value, cidade = $('oc').value.trim();
      if(nome.length < 2) return $('oerr').textContent = 'Informe o nome do estabelecimento.';
      if(U.digits(wa).length < 10) return $('oerr').textContent = 'Informe um WhatsApp válido com DDD.';
      $('fo').querySelectorAll('button').forEach(b => b.disabled = true); $('oerr').textContent = '';
      let slug = U.slug(nome);
      for(let t = 0; t < 4; t++){
        try{
          neg = await api.salvarNegocio({ nome, slug, whatsapp:U.fone(wa), cidade, descricao:'', cor:'#ff6a2b', aberto:true, taxa_entrega:0, pedido_minimo:0, aceita_mesa:true, aceita_retirada:true, aceita_entrega:true, pix_chave:'', tempo_estimado:'30 a 45 min', endereco:'', logo_url:'' });
          if(ex) await api.carregarExemplo(neg.id);
          return iniciar();
        }catch(err){
          if(/duplicate|unique|23505/i.test(err.message)){ slug = U.slug(nome) + '-' + Math.random().toString(36).slice(2, 5); continue; }
          $('oerr').textContent = err.message; $('fo').querySelectorAll('button').forEach(b => b.disabled = false); return;
        }
      }
    });
  }

  /* ---------------- dados ---------------- */
  async function carregarTudo(){
    const c = await api.getCardapio(neg.id); cats = c.categorias; itens = c.itens;
    await recarregarPedidos(true);
  }
  async function recarregarPedidos(silencioso){
    const desde = new Date(Date.now() - 36 * 3600e3).toISOString();
    const lista = await api.pedidos(neg.id, desde);
    const novos = lista.filter(p => p.status === 'novo' && !conhecidos.has(p.id));
    pedidos = lista; lista.forEach(p => conhecidos.add(p.id));
    if(!silencioso && novos.length){ avisoNovo(novos[0]); }
  }
  function aplicarPedido(p){
    const i = pedidos.findIndex(x => x.id === p.id);
    if(i >= 0) pedidos[i] = p; else pedidos.push(p);
    pedidos.sort((a, b) => b.numero - a.numero);
  }

  /* ---------------- casca ---------------- */
  const ABAS = [['pedidos', '🧾', 'Pedidos'], ['cardapio', '📖', 'Cardápio'], ['mesas', '🔳', 'Mesas e QR'], ['relatorios', '📊', 'Relatórios'], ['config', '⚙️', 'Ajustes']];
  function montar(){
    U.tema(neg.cor); document.title = tituloBase;
    $('app').innerHTML = `
      ${FM.modo === 'demo' ? `<div class="demo-bar"><span>🧪 <b>Modo demonstração:</b> os dados ficam só neste navegador.</span><button class="btn ghost sm" id="resetDemo">Resetar demonstração</button></div>` : ''}
      <div class="shell">
        <aside class="side"><div class="logo"><img src="logo-full.png" alt="ForgeMenu"></div>
          ${ABAS.map(a => `<button class="nav-b ${a[0] === aba ? 'on' : ''}" data-aba="${a[0]}"><i>${a[1]}</i>${a[2]}${a[0] === 'pedidos' ? '<span class="cnt" id="navCnt" hidden></span>' : ''}</button>`).join('')}
          <div class="side-foot">${FM.modo === 'supabase' ? `<button class="btn ghost sm full" id="sair">Sair</button>` : 'Feito por ' + U.esc((FM.cfg.empresa && FM.cfg.empresa.nome) || 'CSForge')}</div>
        </aside>
        <section class="main"><header class="top" id="top"></header><div class="content" id="view"></div></section>
      </div>`;
    $('app').querySelectorAll('[data-aba]').forEach(b => b.onclick = () => irAba(b.dataset.aba));
    const r = $('resetDemo'); if(r) r.onclick = async () => { if(await confirmar('Isso apaga os dados da demonstração e recria o exemplo.', 'Resetar')){ api.resetDemo(); location.reload(); } };
    const s = $('sair'); if(s) s.onclick = async () => { await api.sair(); if(unsub) unsub(); location.reload(); };
    topo(); renderAba(); contador();
    if(unsub) unsub();
    unsub = api.assinarPedidos(neg.id, (tipo, p) => {
      const eraConhecido = conhecidos.has(p.id); conhecidos.add(p.id); aplicarPedido(p);
      if(tipo === 'novo' && !eraConhecido && p.status === 'novo') avisoNovo(p);
      contador(); if(aba === 'pedidos') renderBoard();
    });
    clearInterval(montar.t); montar.t = setInterval(async () => {
      try{ await recarregarPedidos(false); contador(); if(aba === 'pedidos') renderBoard(); }catch(e){}
    }, FM.modo === 'demo' ? 4000 : 20000);
    clearInterval(montar.r); montar.r = setInterval(() => { if(aba === 'pedidos' && !document.hidden) renderBoard(); }, 30000);
  }
  if(api.ouvirMudancas) api.ouvirMudancas(m => { if(m && m.t === 'reset') location.reload(); });

  function irAba(a){ aba = a; $('app').querySelectorAll('[data-aba]').forEach(b => b.classList.toggle('on', b.dataset.aba === a)); topo(); renderAba(); }
  function topo(){
    const t = ABAS.find(a => a[0] === aba);
    $('top').innerHTML = `<h1>${t[1]} ${t[2]}</h1>
      ${'Notification' in window && Notification.permission === 'default' ? `<button class="icon-b" id="bNotif" title="Ativar notificações">🔔</button>` : ''}
      <button class="icon-b ${som ? '' : 'off'}" id="bSom" title="${som ? 'Som ligado' : 'Som desligado'}">${som ? '🔊' : '🔇'}</button>
      <button class="toggle ${neg.aberto ? 'on' : ''}" id="bAberto"><span class="sw"></span><span class="tx">${neg.aberto ? 'Recebendo pedidos' : 'Pedidos pausados'}</span></button>`;
    $('bSom').onclick = () => { som = !som; if(som){ audio(); tocar(); } topo(); };
    const n = $('bNotif'); if(n) n.onclick = async () => { try{ await Notification.requestPermission(); }catch(e){} topo(); };
    $('bAberto').onclick = async () => {
      try{ neg = await api.salvarNegocio({ id:neg.id, aberto:!neg.aberto }); topo(); U.toast(neg.aberto ? 'Pedidos liberados' : 'Pedidos pausados'); }catch(e){ U.toast(e.message); }
    };
  }
  function contador(){
    const n = pedidos.filter(p => p.status === 'novo').length, el = $('navCnt');
    if(el){ el.hidden = !n; el.textContent = n; }
  }
  function renderAba(){
    const v = $('view');
    if(aba === 'pedidos') v.innerHTML = viewPedidos(), renderBoard();
    else if(aba === 'cardapio') v.innerHTML = viewCardapio();
    else if(aba === 'mesas') v.innerHTML = viewMesas(), eventosMesas();
    else if(aba === 'relatorios') viewRelatorios();
    else v.innerHTML = viewConfig(), eventosConfig();
  }

  /* =================================================================
     PEDIDOS
     ================================================================= */
  const COLS = [['novo', '🔔 Novos'], ['preparando', '🔥 Em preparo'], ['pronto', '✅ Prontos e saindo'], ['fim', '📦 Finalizados hoje']];
  function viewPedidos(){
    return `<div class="tabs-m" id="tabsM"></div><div class="board" id="board"></div>`;
  }
  function renderBoard(flashId){
    const el = $('board'); if(!el) return;
    const hoje = U.inicioDoDia().toISOString();
    const g = {
      novo: pedidos.filter(p => p.status === 'novo').sort((a, b) => a.numero - b.numero),
      preparando: pedidos.filter(p => p.status === 'preparando').sort((a, b) => a.numero - b.numero),
      pronto: pedidos.filter(p => p.status === 'pronto' || p.status === 'saiu').sort((a, b) => a.numero - b.numero),
      fim: pedidos.filter(p => FINAL.includes(p.status) && p.criado_em >= hoje).sort((a, b) => b.numero - a.numero)
    };
    $('tabsM').innerHTML = COLS.map(c => `<button data-m="${c[0]}" class="${colM === c[0] ? 'on' : ''}">${c[1]} (${g[c[0]].length})</button>`).join('');
    el.innerHTML = COLS.map(c => `<div class="col c-${c[0]} ${colM === c[0] ? 'vis' : ''}"><h2>${c[1]}<span class="n">${g[c[0]].length}</span></h2>${g[c[0]].length ? g[c[0]].map(cartaoPedido).join('') : '<div class="vz">Nenhum pedido aqui</div>'}</div>`).join('');
    if(flashId){ const c = el.querySelector(`[data-id="${flashId}"]`); if(c) c.classList.add('flash'); }
  }
  function cartaoPedido(p){
    const min = U.min(p.criado_em), atraso = (p.status === 'novo' || p.status === 'preparando') && min >= 20;
    const fim = FINAL.includes(p.status);
    const prox = { novo:['preparando', 'Aceitar pedido'], preparando:['pronto', 'Marcar como pronto'], pronto:p.tipo === 'entrega' ? ['saiu', 'Saiu para entrega'] : ['entregue', p.tipo === 'mesa' ? 'Entregue na mesa' : 'Retirado'], saiu:['entregue', 'Confirmar entrega'] }[p.status];
    const onde = p.tipo === 'mesa' ? `Mesa ${U.esc(p.mesa)}` : p.tipo === 'entrega' ? `📍 ${U.esc(p.endereco)}` : 'Retirada no balcão';
    return `<article class="oc ${p.status} ${atraso ? 'late' : ''} ${fim ? 'fim' : ''}" data-id="${p.id}">
      <div class="oc-h"><b>#${p.numero}</b><span class="tipo t-${p.tipo}">${FM.TIPOS[p.tipo]}</span><span class="tm">${fim ? U.hora(p.criado_em) : (min + ' min')}</span></div>
      <div class="oc-cli">${U.esc(p.cliente_nome)} · ${U.esc(U.foneBonito(p.cliente_telefone))}</div>
      <div class="oc-loc">${onde}</div>
      <ul class="oc-its">${p.itens.map(i => `<li><b>${i.qtd}x</b> ${U.esc(i.nome)}${(i.adicionais || []).length ? `<small>+ ${i.adicionais.map(a => U.esc(a.nome)).join(', ')}</small>` : ''}${i.obs ? `<small>“${U.esc(i.obs)}”</small>` : ''}</li>`).join('')}</ul>
      ${p.observacao ? `<div class="oc-obs">📝 ${U.esc(p.observacao)}</div>` : ''}
      <div class="oc-f"><span>${FM.PAGAMENTOS[p.pagamento]}${p.pagamento === 'dinheiro' && p.troco_para ? ' · troco p/ ' + U.brl(p.troco_para) : ''}${p.taxa > 0 ? ' · inclui entrega' : ''}</span><b>${U.brl(p.total)}</b></div>
      <div class="oc-a">
        ${prox && !fim ? `<button class="btn primary sm" data-act="avancar" data-id="${p.id}" data-st="${prox[0]}">${prox[1]}</button>` : ''}
        <button class="btn ghost sm" data-act="imprimir" data-id="${p.id}" title="Imprimir comanda">🖨️</button>
        <button class="btn ghost sm" data-act="zap" data-id="${p.id}" title="WhatsApp do cliente">💬</button>
        ${!fim ? `<button class="btn danger sm" data-act="cancelar" data-id="${p.id}" title="Cancelar pedido">✕</button>` : ''}
      </div></article>`;
  }
  async function mudarStatus(id, st){
    const p = pedidos.find(x => x.id === id); if(!p) return;
    const antes = p.status; p.status = st; renderBoard(); contador();
    try{ const r = await api.atualizarStatus(id, st); if(r) aplicarPedido(r); }
    catch(e){ p.status = antes; renderBoard(); contador(); U.toast('Não foi possível atualizar: ' + e.message); }
  }
  function mensagemCliente(p){
    const n = p.cliente_nome.split(' ')[0], neg_ = neg.nome;
    return ({
      novo:`Olá, ${n}! Recebemos o seu pedido #${p.numero} na ${neg_}. Já vamos preparar!`,
      preparando:`Olá, ${n}! O seu pedido #${p.numero} já está sendo preparado aqui na ${neg_}. 🔥`,
      pronto: p.tipo === 'entrega' ? `Olá, ${n}! O seu pedido #${p.numero} está pronto e vai sair para entrega em instantes. 🛵` : p.tipo === 'mesa' ? `Olá, ${n}! O seu pedido #${p.numero} está pronto e já vai para a sua mesa.` : `Olá, ${n}! O seu pedido #${p.numero} está pronto para retirada na ${neg_}. 🛍️`,
      saiu:`Olá, ${n}! O seu pedido #${p.numero} saiu para entrega. 🛵`,
      entregue:`Olá, ${n}! Obrigado pela preferência na ${neg_}. Bom apetite! 🍔`,
      cancelado:`Olá, ${n}. Infelizmente precisamos cancelar o pedido #${p.numero}. Pedimos desculpas, qualquer dúvida estamos à disposição.`
    })[p.status];
  }
  function imprimir(p){
    $('printArea').className = '';
    $('printArea').innerHTML = `<h2>${U.esc(neg.nome)}</h2><div style="text-align:center">PEDIDO #${p.numero}</div><div style="text-align:center">${new Date(p.criado_em).toLocaleString('pt-BR')}</div><hr>
      <div><b>${U.esc(p.cliente_nome)}</b></div><div>${U.esc(U.foneBonito(p.cliente_telefone))}</div>
      <div>${p.tipo === 'mesa' ? 'MESA ' + U.esc(p.mesa) : p.tipo === 'entrega' ? 'ENTREGA: ' + U.esc(p.endereco) : 'RETIRADA'}</div><hr>
      ${p.itens.map(i => `<div class="r"><span>${i.qtd}x ${U.esc(i.nome)}</span><span>${U.brl(i.total)}</span></div>${(i.adicionais || []).length ? `<small>+ ${i.adicionais.map(a => U.esc(a.nome)).join(', ')}</small>` : ''}${i.obs ? `<small>OBS: ${U.esc(i.obs)}</small>` : ''}`).join('')}<hr>
      ${p.observacao ? `<div>OBS: ${U.esc(p.observacao)}</div><hr>` : ''}
      <div class="r"><span>Subtotal</span><span>${U.brl(p.subtotal)}</span></div>${p.taxa > 0 ? `<div class="r"><span>Entrega</span><span>${U.brl(p.taxa)}</span></div>` : ''}
      <div class="r"><b>TOTAL</b><b>${U.brl(p.total)}</b></div><div>Pagamento: ${FM.PAGAMENTOS[p.pagamento]}${p.troco_para ? ' (troco p/ ' + U.brl(p.troco_para) + ')' : ''}</div>`;
    setTimeout(() => window.print(), 80);
  }
  function avisoNovo(p){
    tocar(); piscarTitulo();
    U.toast(`🔔 Novo pedido #${p.numero} · ${U.brl(p.total)}`);
    if('Notification' in window && Notification.permission === 'granted' && document.hidden){
      try{ new Notification(`Novo pedido #${p.numero}`, { body:`${p.cliente_nome} · ${U.brl(p.total)}` }); }catch(e){}
    }
    if(aba === 'pedidos'){ colM = colM === 'fim' ? 'novo' : colM; renderBoard(p.id); }
  }

  /* =================================================================
     CARDÁPIO (editor)
     ================================================================= */
  function viewCardapio(){
    return `<div class="ed-top"><button class="btn primary" data-act="novaCat">+ Categoria</button><button class="btn ghost" data-act="novoItem">+ Novo item</button><button class="btn ghost" data-act="exemplo">Carregar exemplo</button><span class="muted">${itens.length} itens em ${cats.length} categorias</span></div>
      ${cats.length ? cats.map((c, ci) => {
        const its = itens.filter(i => i.categoria_id === c.id).sort((a, b) => a.ordem - b.ordem);
        return `<section class="ed-cat"><header><h3>${U.esc(c.nome)}</h3>
          <button class="mini" data-act="catCima" data-id="${c.id}" ${ci === 0 ? 'disabled' : ''}>↑</button><button class="mini" data-act="catBaixo" data-id="${c.id}" ${ci === cats.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="mini" data-act="catNome" data-id="${c.id}">Renomear</button><button class="mini" data-act="catExcluir" data-id="${c.id}">Excluir</button>
          <button class="btn primary sm" data-act="novoItem" data-cat="${c.id}">+ Item</button></header>
          ${its.length ? `<div class="ed-grid">${its.map(i => `<div class="ei ${i.disponivel ? '' : 'off'}"><div class="th">${i.imagem_url ? `<img src="${U.esc(i.imagem_url)}" alt="">` : `<div class="ph" style="--h:${hue(i.nome)}">${U.esc(i.emoji || '🍽️')}</div>`}</div>
            <div class="inf"><b>${U.esc(i.nome)}</b><span>${U.brl(i.preco)}</span>${i.destaque ? ' <span class="badge" style="padding:1px 8px">🔥</span>' : ''}</div>
            <div class="btns"><button class="mini" data-act="disp" data-id="${i.id}">${i.disponivel ? 'Disponível' : 'Esgotado'}</button><button class="mini" data-act="editarItem" data-id="${i.id}">Editar</button></div></div>`).join('')}</div>` : '<p class="muted">Nenhum item nesta categoria.</p>'}
        </section>`;
      }).join('') : `<div class="ed-cat" style="text-align:center;padding:40px"><p class="muted" style="margin-bottom:14px">Seu cardápio está vazio.</p><button class="btn primary" data-act="exemplo">Carregar cardápio de exemplo</button></div>`}`;
  }
  async function recarregarCardapio(){ const c = await api.getCardapio(neg.id); cats = c.categorias; itens = c.itens; if(aba === 'cardapio') $('view').innerHTML = viewCardapio(); }
  async function acaoCardapio(act, b){
    const id = b.dataset.id;
    try{
      if(act === 'novaCat'){
        const nome = await pedirTexto('Nova categoria', '', 'Nome da categoria'); if(!nome) return;
        await api.salvarCategoria({ negocio_id:neg.id, nome, ordem:cats.length }); await recarregarCardapio();
      } else if(act === 'catNome'){
        const c = cats.find(x => x.id === id); const nome = await pedirTexto('Renomear categoria', c.nome, 'Nome da categoria'); if(!nome) return;
        await api.salvarCategoria({ id, nome }); await recarregarCardapio();
      } else if(act === 'catExcluir'){
        const c = cats.find(x => x.id === id);
        if(await confirmar(`A categoria "${c.nome}" e todos os itens dela serão excluídos.`, 'Excluir')){ await api.excluirCategoria(id); await recarregarCardapio(); }
      } else if(act === 'catCima' || act === 'catBaixo'){
        const i = cats.findIndex(x => x.id === id), j = act === 'catCima' ? i - 1 : i + 1; if(j < 0 || j >= cats.length) return;
        const a = cats[i], c = cats[j]; const oa = i, oc = j;
        await api.salvarCategoria({ id:a.id, ordem:oc }); await api.salvarCategoria({ id:c.id, ordem:oa }); await recarregarCardapio();
      } else if(act === 'disp'){
        const it = itens.find(x => x.id === id); await api.salvarItem({ id, disponivel:!it.disponivel }); await recarregarCardapio();
      } else if(act === 'novoItem'){ if(!cats.length) return U.toast('Crie uma categoria primeiro.'); formItem(null, b.dataset.cat);
      } else if(act === 'editarItem'){ formItem(itens.find(x => x.id === id));
      } else if(act === 'exemplo'){
        if(await confirmar('O cardápio atual será substituído pelo cardápio de exemplo (hamburgueria).', 'Substituir')){ await api.carregarExemplo(neg.id); await recarregarCardapio(); U.toast('Cardápio de exemplo carregado'); }
      }
    }catch(e){ U.toast(e.message || 'Erro ao salvar'); }
  }
  function reduzirImagem(file, max){
    return new Promise((ok, erro) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); c.toBlob(b => b ? ok(b) : erro(new Error('Imagem inválida')), 'image/jpeg', .82);
      };
      img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Não foi possível ler a imagem.')); };
      img.src = url;
    });
  }
  function formItem(it, catId){
    const novo = !it; it = it || { categoria_id:catId || (cats[0] && cats[0].id), nome:'', descricao:'', preco:'', imagem_url:'', emoji:'🍽️', disponivel:true, destaque:false, adicionais:[] };
    let img = it.imagem_url || '', ads = (it.adicionais || []).map(a => ({ nome:a.nome, preco:a.preco }));
    const linhasAd = () => ads.map((a, i) => `<div class="ad-row"><input data-an="${i}" placeholder="Nome (ex.: Bacon)" value="${U.esc(a.nome)}"><input data-ap="${i}" inputmode="decimal" placeholder="Preço" value="${a.preco === '' ? '' : String(a.preco).replace('.', ',')}"><button class="mini" data-ar="${i}" type="button">✕</button></div>`).join('');
    modal(`<div class="sbody"><h2 style="font-size:1.4rem;margin-bottom:16px;padding-right:40px">${novo ? 'Novo item' : 'Editar item'}</h2>
      <label class="field"><span>Nome</span><input id="in" maxlength="60" value="${U.esc(it.nome)}"></label>
      <label class="field"><span>Descrição</span><textarea id="id" maxlength="220">${U.esc(it.descricao || '')}</textarea></label>
      <div class="row2"><label class="field"><span>Preço (R$)</span><input id="ip" inputmode="decimal" placeholder="0,00" value="${it.preco === '' ? '' : String(it.preco).replace('.', ',')}"></label>
        <label class="field"><span>Categoria</span><select id="ic">${cats.map(c => `<option value="${c.id}" ${c.id === it.categoria_id ? 'selected' : ''}>${U.esc(c.nome)}</option>`).join('')}</select></label></div>
      <div class="row2"><label class="field"><span>Emoji (sem foto)</span><input id="ie" maxlength="4" value="${U.esc(it.emoji || '🍽️')}"></label>
        <div class="field"><span>Foto</span><div class="up"><div class="th" id="ith">${img ? `<img src="${U.esc(img)}" alt="">` : ''}</div><div><input type="file" id="ifile" accept="image/*" hidden><button class="btn ghost sm" type="button" id="iup">Enviar foto</button> <button class="btn ghost sm" type="button" id="irm" ${img ? '' : 'hidden'}>Remover</button></div></div></div></div>
      <div class="sec-t" style="font-size:.78rem;text-transform:uppercase;letter-spacing:.1em;color:var(--mut);font-weight:700;margin:6px 0 8px">Adicionais</div>
      <div id="ads">${linhasAd()}</div><button class="btn ghost sm" type="button" id="adAdd">+ Adicional</button>
      <div style="display:grid;gap:10px;margin-top:18px"><label class="check"><input type="checkbox" id="idest" ${it.destaque ? 'checked' : ''}> Marcar como “Mais pedido”</label><label class="check"><input type="checkbox" id="idisp" ${it.disponivel ? 'checked' : ''}> Disponível para pedido</label></div>
      <p class="err" id="ierr" role="alert"></p></div>
      <div class="sfoot">${novo ? '' : '<button class="btn danger" id="idel" type="button">Excluir</button>'}<button class="btn primary full" id="isave" type="button">Salvar item</button></div>`, true);
    const lerAds = () => { document.querySelectorAll('[data-an]').forEach(i => ads[+i.dataset.an].nome = i.value); document.querySelectorAll('[data-ap]').forEach(i => ads[+i.dataset.ap].preco = i.value); };
    const redesenhaAds = () => { $('ads').innerHTML = linhasAd(); ligaAds(); };
    const ligaAds = () => document.querySelectorAll('[data-ar]').forEach(b => b.onclick = () => { lerAds(); ads.splice(+b.dataset.ar, 1); redesenhaAds(); });
    ligaAds();
    $('adAdd').onclick = () => { lerAds(); ads.push({ nome:'', preco:'' }); redesenhaAds(); };
    $('iup').onclick = () => $('ifile').click();
    $('irm').onclick = () => { img = ''; $('ith').innerHTML = ''; $('irm').hidden = true; };
    $('ifile').onchange = async e => {
      const f = e.target.files[0]; if(!f) return;
      $('iup').disabled = true; $('iup').textContent = 'Enviando...';
      try{ const blob = await reduzirImagem(f, 720); img = await api.uploadImagem(blob); $('ith').innerHTML = `<img src="${U.esc(img)}" alt="">`; $('irm').hidden = false; }
      catch(err){ $('ierr').textContent = err.message; }
      $('iup').disabled = false; $('iup').textContent = 'Enviar foto';
    };
    if(!novo) $('idel').onclick = async () => { if(await confirmar(`Excluir "${it.nome}"?`, 'Excluir')){ try{ await api.excluirItem(it.id); await recarregarCardapio(); }catch(e){ U.toast(e.message); } } };
    $('isave').onclick = async () => {
      lerAds();
      const nome = $('in').value.trim(), preco = Number(String($('ip').value).replace(',', '.'));
      if(nome.length < 2) return $('ierr').textContent = 'Informe o nome do item.';
      if(!isFinite(preco) || preco < 0 || $('ip').value.trim() === '') return $('ierr').textContent = 'Informe um preço válido.';
      const adicionais = ads.filter(a => String(a.nome).trim()).map(a => ({ nome:String(a.nome).trim(), preco:Number(String(a.preco || 0).replace(',', '.')) || 0 }));
      const catId = $('ic').value;
      const dados = { negocio_id:neg.id, categoria_id:catId, nome, descricao:$('id').value.trim(), preco, imagem_url:img, emoji:$('ie').value.trim() || '🍽️', disponivel:$('idisp').checked, destaque:$('idest').checked, adicionais };
      if(it.id) dados.id = it.id; else dados.ordem = Math.max(0, ...itens.filter(i => i.categoria_id === catId).map(i => Number(i.ordem) || 0)) + 1;
      $('isave').disabled = true;
      try{ await api.salvarItem(dados); fecharModal(); await recarregarCardapio(); U.toast('Item salvo'); }
      catch(err){ $('ierr').textContent = err.message; $('isave').disabled = false; }
    };
  }

  /* =================================================================
     MESAS E QR
     ================================================================= */
  function linkBase(){ const u = new URL('cardapio.html', location.href); u.search = ''; u.hash = ''; return u.href + '?n=' + encodeURIComponent(neg.slug); }
  function viewMesas(){
    const n = Math.max(0, Math.min(60, parseInt(localStorage.getItem('fm_mesas') || '8', 10) || 0));
    const base = linkBase();
    return `<div class="link-box"><div><b>Link do cardápio</b><br><span class="muted" style="font-size:.8rem">Cole na bio do Instagram, no WhatsApp ou imprima o QR Code.</span></div><code id="lk">${U.esc(base)}</code><button class="btn ghost sm" id="cpLink">Copiar</button><a class="btn ghost sm" target="_blank" rel="noopener" href="${U.esc(base)}">Abrir</a></div>
      <div class="qr-top"><label class="field"><span>Quantidade de mesas</span><input id="nm" type="number" min="0" max="60" value="${n}" style="width:140px"></label><button class="btn primary" id="gerar">Atualizar QR Codes</button><button class="btn ghost" id="impQr">🖨️ Imprimir todos</button></div>
      <div class="qr-grid" id="qrg">${cartoesQr(n)}</div>`;
  }
  function cartoesQr(n){
    const base = linkBase();
    const um = (titulo, link) => `<div class="qr-card">${FM.qrSvg(link, { cor:'#111' })}<b>${U.esc(titulo)}</b><small>${U.esc(neg.nome)}</small></div>`;
    return um('Cardápio geral', base) + Array.from({ length:n }, (_, i) => um('Mesa ' + (i + 1), base + '&mesa=' + (i + 1))).join('');
  }
  function eventosMesas(){
    $('cpLink').onclick = () => U.copiar($('lk').textContent, 'Link copiado!');
    $('gerar').onclick = () => { const n = Math.max(0, Math.min(60, parseInt($('nm').value, 10) || 0)); try{ localStorage.setItem('fm_mesas', n); }catch(e){} $('qrg').innerHTML = cartoesQr(n); };
    $('impQr').onclick = () => {
      $('printArea').className = 'qrs';
      $('printArea').innerHTML = `<style>@media print{#printArea.qrs{width:auto;padding:10mm;font-family:Arial,sans-serif}#printArea .g{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm}#printArea .qr-card{break-inside:avoid;border:1px solid #bbb;border-radius:10px;padding:8px;text-align:center;color:#000}#printArea svg{width:100%;height:auto}#printArea b{display:block;font-size:16px}#printArea small{display:none}}</style><div class="g">${$('qrg').innerHTML}</div>`;
      setTimeout(() => window.print(), 80);
    };
  }

  /* =================================================================
     RELATÓRIOS
     ================================================================= */
  async function viewRelatorios(){
    $('view').innerHTML = `<div class="per" id="per">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(p => `<button data-p="${p[0]}" class="${relPer === p[0] ? 'on' : ''}">${p[1]}</button>`).join('')}</div><div id="relBody"><div class="skel" style="height:300px"></div></div>`;
    $('per').onclick = e => { const b = e.target.closest('button'); if(b){ relPer = +b.dataset.p; viewRelatorios(); } };
    let lista = [];
    try{
      const ini = relPer === 1 ? U.inicioDoDia() : U.inicioDoDia(new Date(Date.now() - (relPer - 1) * 864e5));
      lista = await api.pedidos(neg.id, ini.toISOString());
    }catch(e){ $('relBody').innerHTML = `<p class="muted">${U.esc(e.message)}</p>`; return; }
    const ok = lista.filter(p => p.status !== 'cancelado'), canc = lista.length - ok.length;
    const fat = ok.reduce((s, p) => s + Number(p.total), 0), ticket = ok.length ? fat / ok.length : 0;
    // série principal
    let serie;
    if(relPer === 1){
      serie = Array.from({ length:24 }, (_, h) => ({ r:String(h).padStart(2, '0') + 'h', v:0 }));
      ok.forEach(p => { serie[new Date(p.criado_em).getHours()].v += Number(p.total); });
      serie = serie.filter((s, i) => i >= 10 && i <= 23);
    } else {
      serie = Array.from({ length:relPer }, (_, k) => { const d = new Date(Date.now() - (relPer - 1 - k) * 864e5); return { k:d.toDateString(), r:U.dia(d.toISOString()), v:0 }; });
      ok.forEach(p => { const s = serie.find(x => x.k === new Date(p.criado_em).toDateString()); if(s) s.v += Number(p.total); });
    }
    // itens mais vendidos
    const mapa = {}; ok.forEach(p => p.itens.forEach(i => { const m = mapa[i.nome] || (mapa[i.nome] = { q:0, v:0 }); m.q += i.qtd; m.v += Number(i.total); }));
    const top = Object.entries(mapa).sort((a, b) => b[1].q - a[1].q).slice(0, 6), maxQ = top.length ? top[0][1].q : 1;
    // tipos
    const tp = { entrega:0, retirada:0, mesa:0 }; ok.forEach(p => tp[p.tipo]++);
    const cor = { entrega:'#38bdf8', retirada:'#fbbf24', mesa:'#a78bfa' };
    let acum = 0;
    const seg = Object.entries(tp).filter(x => x[1]).map(([k, v]) => { const pct = v / ok.length * 100; const s = `<circle cx="18" cy="18" r="15.9155" fill="none" stroke="${cor[k]}" stroke-width="5" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${25 - acum}"></circle>`; acum += pct; return s; }).join('');
    // horários
    const horas = Array.from({ length:24 }, (_, h) => ({ r:String(h).padStart(2, '0'), v:0 })); ok.forEach(p => horas[new Date(p.criado_em).getHours()].v++);
    const h2 = horas.filter((h, i) => i >= 10 && i <= 23);
    $('relBody').innerHTML = `
      <div class="kpis"><div class="kpi"><span>Faturamento</span><b>${U.brl(fat)}</b><small>${relPer === 1 ? 'hoje' : 'últimos ' + relPer + ' dias'}</small></div>
        <div class="kpi"><span>Pedidos</span><b>${ok.length}</b><small>${canc} cancelado${canc === 1 ? '' : 's'}</small></div>
        <div class="kpi"><span>Ticket médio</span><b>${U.brl(ticket)}</b><small>por pedido</small></div>
        <div class="kpi"><span>Mais vendido</span><b style="font-size:1.2rem;line-height:1.3">${top[0] ? U.esc(top[0][0]) : '—'}</b><small>${top[0] ? top[0][1].q + ' unidades' : 'sem vendas'}</small></div></div>
      <div class="charts"><div class="chart"><h3>${relPer === 1 ? 'Vendas por hora' : 'Faturamento por dia'}</h3>${barras(serie, true)}</div>
        <div class="chart"><h3>Tipo de pedido</h3>${ok.length ? `<div class="donut"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9155" fill="none" stroke="#2a231f" stroke-width="5"></circle>${seg}</svg><ul>${Object.entries(tp).map(([k, v]) => `<li><i style="background:${cor[k]}"></i>${FM.TIPOS[k]} · <b>${v}</b></li>`).join('')}</ul></div>` : '<p class="muted">Sem dados.</p>'}</div>
        <div class="chart"><h3>Itens mais vendidos</h3>${top.length ? top.map(([n, m]) => `<div class="hbar"><span title="${U.esc(n)}">${U.esc(n)}</span><div class="tr"><i style="width:${m.q / maxQ * 100}%"></i></div><b>${m.q} un.</b></div>`).join('') : '<p class="muted">Sem vendas no período.</p>'}</div>
        <div class="chart"><h3>Horários de pico (pedidos)</h3>${barras(h2, false)}</div></div>`;
    requestAnimationFrame(() => document.querySelectorAll('.bar i[data-h]').forEach(i => i.style.height = i.dataset.h));
  }
  function barras(dados, dinheiro){
    const max = Math.max(1, ...dados.map(d => d.v));
    return `<div class="bars">${dados.map(d => `<div class="bar"><i style="height:3px" data-h="${Math.max(2, d.v / max * 100)}%" data-v="${dinheiro ? U.brl(d.v) : d.v + ' pedido' + (d.v === 1 ? '' : 's')}"></i><small>${d.r}</small></div>`).join('')}</div>`;
  }

  /* =================================================================
     CONFIGURAÇÕES
     ================================================================= */
  const CORES = ['#ff6a2b', '#ef4444', '#f59e0b', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899'];
  function viewConfig(){
    return `<form class="cfg" id="cfg" novalidate>
      <div class="card"><h3>Dados do estabelecimento</h3>
        <label class="field"><span>Nome</span><input id="cn" maxlength="60" value="${U.esc(neg.nome)}"></label>
        <label class="field"><span>Descrição curta</span><input id="cd" maxlength="120" value="${U.esc(neg.descricao || '')}"></label>
        <div class="row2"><label class="field"><span>WhatsApp (com DDD)</span><input id="cw" inputmode="tel" value="${U.esc(U.foneBonito(neg.whatsapp || ''))}"></label><label class="field"><span>Cidade</span><input id="cci" maxlength="15" value="${U.esc(neg.cidade || '')}"></label></div>
        <label class="field"><span>Endereço</span><input id="ce" value="${U.esc(neg.endereco || '')}"></label>
        <label class="field"><span>Link do cardápio (final do endereço)</span><input id="cs" value="${U.esc(neg.slug)}"></label>
        <div class="field"><span>Cor da marca</span><div class="cores" id="cores">${CORES.map(c => `<button type="button" style="background:${c}" data-c="${c}" class="${neg.cor === c ? 'on' : ''}" aria-label="${c}"></button>`).join('')}</div></div></div>
      <div class="card"><h3>Pedidos</h3>
        <div class="tipos-c"><label class="check"><input type="checkbox" id="ta" ${neg.aceita_entrega ? 'checked' : ''}> Aceitar entrega</label><label class="check"><input type="checkbox" id="tr" ${neg.aceita_retirada ? 'checked' : ''}> Aceitar retirada no balcão</label><label class="check"><input type="checkbox" id="tm" ${neg.aceita_mesa ? 'checked' : ''}> Aceitar pedidos na mesa (QR Code)</label></div>
        <div class="row2" style="margin-top:16px"><label class="field"><span>Taxa de entrega (R$)</span><input id="cx" inputmode="decimal" value="${String(Number(neg.taxa_entrega || 0)).replace('.', ',')}"></label><label class="field"><span>Pedido mínimo (R$)</span><input id="cm" inputmode="decimal" value="${String(Number(neg.pedido_minimo || 0)).replace('.', ',')}"></label></div>
        <label class="field"><span>Tempo estimado</span><input id="ct" maxlength="30" value="${U.esc(neg.tempo_estimado || '')}" placeholder="Ex.: 30 a 45 min"></label></div>
      <div class="card"><h3>Pix</h3><p class="muted" style="font-size:.85rem;margin-bottom:12px">Informe a chave Pix exatamente como cadastrada no banco (telefone com +55, e-mail, CPF/CNPJ ou chave aleatória). O cliente recebe um QR Code com o valor do pedido.</p>
        <label class="field"><span>Chave Pix</span><input id="cp" value="${U.esc(neg.pix_chave || '')}"></label></div>
      <p class="err" id="cerr" role="alert"></p>
      <button class="btn primary" type="submit" id="csave">Salvar alterações</button></form>`;
  }
  function eventosConfig(){
    let cor = neg.cor;
    $('cw').addEventListener('input', e => e.target.value = U.mask(e.target.value));
    $('cores').onclick = e => { const b = e.target.closest('[data-c]'); if(!b) return; cor = b.dataset.c; U.tema(cor); $('cores').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
    $('cfg').addEventListener('submit', async e => {
      e.preventDefault();
      const num = v => Number(String(v).replace(',', '.')) || 0;
      const nome = $('cn').value.trim(), slug = U.slug($('cs').value);
      if(nome.length < 2) return $('cerr').textContent = 'Informe o nome.';
      if(!$('ta').checked && !$('tr').checked && !$('tm').checked) return $('cerr').textContent = 'Ative ao menos um tipo de pedido.';
      $('csave').disabled = true; $('cerr').textContent = '';
      try{
        neg = await api.salvarNegocio({ id:neg.id, nome, slug, descricao:$('cd').value.trim(), whatsapp:U.digits($('cw').value) ? U.fone($('cw').value) : '', cidade:$('cci').value.trim(), endereco:$('ce').value.trim(),
          cor, aceita_entrega:$('ta').checked, aceita_retirada:$('tr').checked, aceita_mesa:$('tm').checked, taxa_entrega:num($('cx').value), pedido_minimo:num($('cm').value), tempo_estimado:$('ct').value.trim(), pix_chave:$('cp').value.trim() });
        U.tema(neg.cor); U.toast('Alterações salvas'); $('cs').value = neg.slug;
      }catch(err){ $('cerr').textContent = /duplicate|unique|23505/i.test(err.message) ? 'Esse link já está em uso. Escolha outro.' : err.message; }
      $('csave').disabled = false;
    });
  }

  /* ---------------- eventos globais ---------------- */
  document.addEventListener('click', async e => {
    const m = e.target.closest('[data-m]'); if(m && $('tabsM')){ colM = m.dataset.m; return renderBoard(); }
    const b = e.target.closest('[data-act]'); if(!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if(aba === 'pedidos'){
      const p = pedidos.find(x => x.id === id); if(!p) return;
      if(act === 'avancar') mudarStatus(id, b.dataset.st);
      else if(act === 'cancelar'){ if(await confirmar(`Cancelar o pedido #${p.numero} de ${p.cliente_nome}?`, 'Cancelar pedido')) mudarStatus(id, 'cancelado'); }
      else if(act === 'imprimir') imprimir(p);
      else if(act === 'zap') window.open(`https://wa.me/${p.cliente_telefone}?text=${encodeURIComponent(mensagemCliente(p))}`, '_blank', 'noopener');
    } else if(aba === 'cardapio') acaoCardapio(act, b);
  });

  iniciar();
})();
