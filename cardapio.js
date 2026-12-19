/* ForgeMenu - cardápio do cliente. Autor: Lucas da Conceição */
(function(){
  'use strict';
  const FM = window.FM, U = FM.U, api = FM.api, qs = FM.qs;
  const $ = id => document.getElementById(id);
  const slug = qs.get('n') || (FM.modo === 'demo' ? 'demo' : '');
  const mesaQ = (qs.get('mesa') || '').slice(0, 10);
  if(qs.has('embed')) document.body.classList.add('embed');

  let neg = null, cats = [], itens = [], cart = [], track = null, termo = '', poll = null, sheetAberto = null;
  let co = { tipo:'', mesa:'', nome:'', telefone:'', endereco:'', pagamento:'pix', troco:'' };

  const kCart = () => 'fm_cart_' + neg.id, kPed = () => 'fm_pedido_' + neg.id;
  const ler = k => { try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } };
  const gravar = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
  const apagar = k => { try{ localStorage.removeItem(k); }catch(e){} };
  const hue = s => { let h = 0; for(const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const linhaTotal = l => (l.preco + l.adicionais.reduce((s, a) => s + a.preco, 0)) * l.qtd;
  const subtotal = () => cart.reduce((s, l) => s + linhaTotal(l), 0);
  const qtdTotal = () => cart.reduce((s, l) => s + l.qtd, 0);
  const FINAL = ['entregue', 'cancelado'];

  /* ---------------- carregar ---------------- */
  function erro(titulo, msg){
    $('loading').hidden = true; $('conteudo').hidden = true;
    const e = $('erro'); e.hidden = false;
    e.innerHTML = `<div style="font-size:3rem">🍽️</div><h1>${U.esc(titulo)}</h1><p>${U.esc(msg || '')}</p>`;
  }
  async function carregar(){
    try{
      if(!slug) return erro('Link inválido', 'Escaneie o QR Code do estabelecimento ou peça o link do cardápio.');
      neg = await api.getNegocio(slug);
      if(!neg) return erro('Cardápio não encontrado', 'Confira o link ou o QR Code que você recebeu.');
      U.tema(neg.cor); document.title = neg.nome + ' | Cardápio';
      const c = await api.getCardapio(neg.id); cats = c.categorias; itens = c.itens;
      cart = ler(kCart()) || []; track = ler(kPed());
      const cli = ler('fm_cliente') || {};
      co = { ...co, nome:cli.nome || '', telefone:cli.telefone || '', endereco:cli.endereco || '', tipo:'', mesa:mesaQ };
      $('loading').hidden = true; $('conteudo').hidden = false;
      renderTopo(); renderLista(); renderBarras(); iniciarTracking();
    }catch(e){ erro('Não foi possível carregar o cardápio', e.message); }
  }

  /* ---------------- topo ---------------- */
  function renderTopo(){
    const logo = neg.logo_url ? `<img src="${U.esc(neg.logo_url)}" alt="">` : U.esc((neg.nome || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase());
    const tipos = [neg.aceita_entrega && '🛵 Entrega', neg.aceita_retirada && '🛍️ Retirada', neg.aceita_mesa && '🍽️ Mesa'].filter(Boolean);
    $('hero').innerHTML = `
      <div class="mcover"><i>🍔</i><i>🍟</i><i>🥤</i></div>
      <div class="mhead"><div class="mlogo">${logo}</div><div><h1>${U.esc(neg.nome)}</h1>${neg.descricao ? `<p>${U.esc(neg.descricao)}</p>` : ''}</div></div>
      <div class="mchips">
        <span class="mchip ${neg.aberto ? 'on' : 'off'}"><span class="dot ${neg.aberto ? 'pulse' : ''}"></span>${neg.aberto ? 'Aberto agora' : 'Fechado no momento'}</span>
        ${neg.tempo_estimado ? `<span class="mchip">⏱️ ${U.esc(neg.tempo_estimado)}</span>` : ''}
        ${neg.aceita_entrega ? `<span class="mchip">🛵 Entrega ${Number(neg.taxa_entrega) > 0 ? U.brl(neg.taxa_entrega) : 'grátis'}</span>` : ''}
        ${Number(neg.pedido_minimo) > 0 ? `<span class="mchip">Mínimo ${U.brl(neg.pedido_minimo)}</span>` : ''}
        ${mesaQ ? `<span class="mchip">🍽️ Mesa ${U.esc(mesaQ)}</span>` : ''}
      </div>
      <div class="msearch"><input id="busca" type="search" placeholder="Buscar no cardápio..." autocomplete="off" aria-label="Buscar no cardápio"></div>`;
    $('busca').addEventListener('input', U.debounce(e => { termo = U.norm(e.target.value.trim()); renderLista(); }, 120));
    const b = $('banner');
    if(!neg.aberto){ b.hidden = false; b.textContent = 'Estamos fechados no momento. Você pode olhar o cardápio, mas os pedidos estão pausados.'; } else b.hidden = true;
    $('rodape').innerHTML = `Cardápio digital por <b>${U.esc(FM.cfg.produto || 'ForgeMenu')}</b>${FM.cfg.empresa && FM.cfg.empresa.nome ? ' · ' + U.esc(FM.cfg.empresa.nome) : ''}`;
    if(tipos.length === 0) $('banner').hidden = false;
  }

  /* ---------------- lista ---------------- */
  function imagemHtml(i){
    if(i.imagem_url) return `<img src="${U.esc(i.imagem_url)}" alt="${U.esc(i.nome)}" loading="lazy">`;
    return `<div class="ph" style="--h:${hue(i.nome)}">${U.esc(i.emoji || '🍽️')}</div>`;
  }
  function renderLista(){
    const grupos = cats.map(c => ({ c, its: itens.filter(i => i.categoria_id === c.id && (!termo || U.norm(i.nome + ' ' + (i.descricao || '')).includes(termo))) })).filter(g => g.its.length);
    if(!grupos.length){
      $('cats').innerHTML = '';
      $('lista').innerHTML = `<div class="vazio"><div style="font-size:2.6rem">🔎</div><p>${termo ? 'Nada encontrado para essa busca.' : 'O cardápio ainda não tem itens.'}</p></div>`;
      return;
    }
    $('cats').innerHTML = grupos.map((g, k) => `<button data-c="${g.c.id}" class="${k === 0 ? 'on' : ''}">${U.esc(g.c.nome)}</button>`).join('');
    $('lista').innerHTML = grupos.map(g => `
      <section class="cat-sec" id="cat-${g.c.id}" data-cat="${g.c.id}">
        <h2>${U.esc(g.c.nome)}</h2>
        <div class="itens">${g.its.map(i => `
          <article class="it ${i.disponivel ? '' : 'off'}" data-id="${i.id}" tabindex="0" role="button" aria-label="${U.esc(i.nome)}">
            <div class="it-body">
              ${i.destaque ? '<span class="hot">🔥 Mais pedido</span>' : ''}
              <h3>${U.esc(i.nome)}</h3>
              ${i.descricao ? `<p>${U.esc(i.descricao)}</p>` : ''}
              <div class="preco">${U.brl(i.preco)}</div>
            </div>
            <div class="it-img">${imagemHtml(i)}${i.disponivel ? '<button class="add" tabindex="-1" aria-hidden="true">+</button>' : '<span class="esgotado">Esgotado</span>'}</div>
          </article>`).join('')}</div>
      </section>`).join('');
    espionar();
  }
  let obs = null;
  function espionar(){
    if(obs) obs.disconnect();
    if(!('IntersectionObserver' in window)) return;
    obs = new IntersectionObserver(en => {
      en.forEach(x => {
        if(!x.isIntersecting) return;
        $('cats').querySelectorAll('button').forEach(b => {
          const on = b.dataset.c === x.target.dataset.cat; b.classList.toggle('on', on);
          if(on) b.scrollIntoView({ inline:'center', block:'nearest', behavior:'smooth' });
        });
      });
    }, { rootMargin:'-120px 0px -70% 0px' });
    document.querySelectorAll('.cat-sec').forEach(s => obs.observe(s));
  }
  $('cats').addEventListener('click', e => {
    const b = e.target.closest('button'); if(!b) return;
    const s = document.getElementById('cat-' + b.dataset.c); if(s) s.scrollIntoView({ behavior:'smooth', block:'start' });
  });
  $('lista').addEventListener('click', e => { const c = e.target.closest('.it'); if(c) abrirItem(c.dataset.id); });
  $('lista').addEventListener('keydown', e => { if((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('it')){ e.preventDefault(); abrirItem(e.target.dataset.id); } });

  /* ---------------- sheet genérico ---------------- */
  function sheet(html, nome){
    sheetAberto = nome || 'x';
    $('host').innerHTML = `<div class="sheet-wrap" id="sw"><div class="sheet" role="dialog" aria-modal="true"><button class="sx" id="sx" aria-label="Fechar">×</button>${html}</div></div>`;
    document.body.classList.add('lock'); renderBarras();
    $('sx').onclick = fechar;
    $('sw').addEventListener('mousedown', e => { if(e.target.id === 'sw') fechar(); });
  }
  function fechar(){
    const era = sheetAberto; sheetAberto = null;
    $('host').innerHTML = ''; document.body.classList.remove('lock');
    if(era === 'track' && track && FINAL.includes(track.status)) limparTrack();
    renderBarras();
  }
  addEventListener('keydown', e => { if(e.key === 'Escape' && sheetAberto) fechar(); });

  /* ---------------- item ---------------- */
  function abrirItem(id){
    const it = itens.find(x => x.id === id); if(!it) return;
    const st = { qtd:1, ads:new Set() };
    const ads = it.adicionais || [];
    const totalAtual = () => (Number(it.preco) + ads.filter(a => st.ads.has(a.nome)).reduce((s, a) => s + Number(a.preco), 0)) * st.qtd;
    const podeAdd = neg.aberto && it.disponivel;
    sheet(`
      <div class="s-img">${imagemHtml(it)}</div>
      <div class="sbody">
        <div class="s-title"><h2>${U.esc(it.nome)}</h2><div class="s-price">${U.brl(it.preco)}</div></div>
        ${it.descricao ? `<p class="s-desc">${U.esc(it.descricao)}</p>` : ''}
        ${ads.length ? `<div class="sec-t">Adicionais</div>${ads.map(a => `<label class="ad"><input type="checkbox" data-a="${U.esc(a.nome)}"><span>${U.esc(a.nome)}</span><b>+ ${U.brl(a.preco)}</b></label>`).join('')}` : ''}
        <div class="sec-t">Observações</div>
        <label class="field" style="margin:0"><textarea id="iobs" maxlength="200" placeholder="Ex.: sem cebola, ponto da carne..."></textarea></label>
      </div>
      <div class="sfoot">
        <div class="qty"><button id="qm" aria-label="Menos">−</button><b id="qn">1</b><button id="qp" aria-label="Mais">+</button></div>
        <button class="btn primary full" id="iadd" ${podeAdd ? '' : 'disabled'}>${podeAdd ? 'Adicionar · ' + U.brl(totalAtual()) : (it.disponivel ? 'Fechado no momento' : 'Esgotado')}</button>
      </div>`, 'item');
    const atual = () => { $('qn').textContent = st.qtd; if(podeAdd) $('iadd').textContent = 'Adicionar · ' + U.brl(totalAtual()); };
    $('qm').onclick = () => { st.qtd = Math.max(1, st.qtd - 1); atual(); };
    $('qp').onclick = () => { st.qtd = Math.min(50, st.qtd + 1); atual(); };
    $('host').querySelectorAll('.ad').forEach(l => {
      const cb = l.querySelector('input');
      cb.addEventListener('change', () => { cb.checked ? st.ads.add(cb.dataset.a) : st.ads.delete(cb.dataset.a); l.classList.toggle('on', cb.checked); atual(); });
    });
    $('iadd').onclick = () => {
      const escolhidos = ads.filter(a => st.ads.has(a.nome)).map(a => ({ nome:a.nome, preco:Number(a.preco) }));
      const ob = $('iobs').value.trim();
      const key = it.id + '|' + escolhidos.map(a => a.nome).sort().join(',') + '|' + ob;
      const ex = cart.find(l => l.key === key);
      if(ex) ex.qtd = Math.min(50, ex.qtd + st.qtd);
      else cart.push({ key, item_id:it.id, nome:it.nome, preco:Number(it.preco), emoji:it.emoji, imagem:it.imagem_url || '', qtd:st.qtd, adicionais:escolhidos, obs:ob });
      gravar(kCart(), cart); fechar(); U.toast('Adicionado à sacola');
    };
  }

  /* ---------------- barras flutuantes ---------------- */
  function renderBarras(){
    const b = $('cartBar'), n = qtdTotal();
    b.hidden = !(n > 0 && !sheetAberto);
    if(n > 0) b.innerHTML = `<span class="q">${n}</span><span class="t">Ver sacola</span><span>${U.brl(subtotal())}</span>`;
    const p = $('trackPill');
    if(track && !sheetAberto){
      p.hidden = false;
      p.innerHTML = `<span class="dot ${FINAL.includes(track.status) ? '' : 'pulse'}"></span>Pedido #${track.numero} · ${rotuloStatus(track.status)}`;
    } else p.hidden = true;
  }
  $('cartBar').onclick = () => abrirSacola();
  $('trackPill').onclick = () => abrirTracking();

  /* ---------------- sacola ---------------- */
  function abrirSacola(){
    if(!cart.length) return;
    const linhas = cart.map((l, i) => `
      <div class="cl">
        <div class="cl-img">${l.imagem ? `<img src="${U.esc(l.imagem)}" alt="">` : `<div class="ph" style="--h:${hue(l.nome)}">${U.esc(l.emoji || '🍽️')}</div>`}</div>
        <div class="cl-info"><b>${U.esc(l.nome)}</b>${l.adicionais.length ? `<small>+ ${l.adicionais.map(a => U.esc(a.nome)).join(', ')}</small>` : ''}${l.obs ? `<small>“${U.esc(l.obs)}”</small>` : ''}</div>
        <div class="cl-side"><strong>${U.brl(linhaTotal(l))}</strong>
          <div class="qty"><button data-d="-1" data-i="${i}" aria-label="Menos">−</button><b>${l.qtd}</b><button data-d="1" data-i="${i}" aria-label="Mais">+</button></div></div>
      </div>`).join('');
    const min = Number(neg.pedido_minimo || 0);
    sheet(`
      <div class="sbody"><h2 class="sh-title">Sua sacola</h2>${linhas}
        <div class="tot"><div class="final"><span>Subtotal</span><span>${U.brl(subtotal())}</span></div></div>
        ${min > subtotal() ? `<p class="err" style="margin-top:12px">Faltam ${U.brl(min - subtotal())} para o pedido mínimo de ${U.brl(min)}.</p>` : ''}
      </div>
      <div class="sfoot"><button class="btn ghost" id="cmais">+ Itens</button><button class="btn primary full" id="cgo" ${(!neg.aberto || min > subtotal()) ? 'disabled' : ''}>${neg.aberto ? 'Continuar' : 'Fechado no momento'}</button></div>`, 'cart');
    $('host').querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const l = cart[+b.dataset.i]; l.qtd += +b.dataset.d;
      if(l.qtd <= 0) cart.splice(+b.dataset.i, 1); else l.qtd = Math.min(50, l.qtd);
      gravar(kCart(), cart);
      if(!cart.length){ fechar(); } else abrirSacola();
    });
    $('cmais').onclick = fechar;
    $('cgo').onclick = abrirCheckout;
  }

  /* ---------------- checkout ---------------- */
  function tiposDisponiveis(){ return ['entrega', 'retirada', 'mesa'].filter(t => neg['aceita_' + t]); }
  function abrirCheckout(){
    const tipos = tiposDisponiveis();
    if(!tipos.length){ U.toast('Este estabelecimento não está aceitando pedidos online.'); return; }
    if(!co.tipo || !tipos.includes(co.tipo)) co.tipo = (mesaQ && tipos.includes('mesa')) ? 'mesa' : tipos[0];
    const meta = { entrega:['🛵', 'Entrega'], retirada:['🛍️', 'Retirada'], mesa:['🍽️', 'Na mesa'] };
    sheet(`
      <div class="sbody">
        <h2 class="sh-title">Finalizar pedido</h2>
        <div class="sec-t" style="margin-top:0">Como você quer receber?</div>
        <div class="opts" id="tipos">${['entrega', 'retirada', 'mesa'].map(t => `<button class="opt ${co.tipo === t ? 'on' : ''}" data-t="${t}" ${tipos.includes(t) ? '' : 'disabled'}><i>${meta[t][0]}</i>${meta[t][1]}</button>`).join('')}</div>
        <div id="campoMesa" ${co.tipo === 'mesa' ? '' : 'hidden'}><label class="field"><span>Número da mesa</span><input id="fMesa" inputmode="numeric" maxlength="10" value="${U.esc(co.mesa)}"></label></div>
        <div class="row2">
          <label class="field"><span>Seu nome</span><input id="fNome" autocomplete="name" value="${U.esc(co.nome)}"></label>
          <label class="field"><span>WhatsApp</span><input id="fTel" inputmode="tel" autocomplete="tel" placeholder="(00) 00000-0000" value="${U.esc(co.telefone)}"></label>
        </div>
        <div id="campoEnd" ${co.tipo === 'entrega' ? '' : 'hidden'}><label class="field"><span>Endereço de entrega (rua, número, bairro)</span><input id="fEnd" autocomplete="street-address" value="${U.esc(co.endereco)}"></label></div>
        <div class="sec-t">Pagamento</div>
        <div class="opts" id="pags">${[['pix', '⚡', 'Pix'], ['cartao', '💳', 'Cartão'], ['dinheiro', '💵', 'Dinheiro']].map(p => `<button class="opt ${co.pagamento === p[0] ? 'on' : ''}" data-p="${p[0]}"><i>${p[1]}</i>${p[2]}</button>`).join('')}</div>
        <div id="campoTroco" ${co.pagamento === 'dinheiro' ? '' : 'hidden'}><label class="field"><span>Troco para quanto? (opcional)</span><input id="fTroco" inputmode="decimal" placeholder="Ex.: 100" value="${U.esc(co.troco)}"></label></div>
        <div class="tot" id="resumo"></div>
        <p class="err" id="cerr" role="alert"></p>
      </div>
      <div class="sfoot"><button class="btn ghost" id="cvolta">Voltar</button><button class="btn primary full" id="cok">Confirmar pedido</button></div>`, 'checkout');
    const atualizar = () => {
      const taxa = co.tipo === 'entrega' ? Number(neg.taxa_entrega || 0) : 0;
      $('resumo').innerHTML = `<div><span>Subtotal</span><span>${U.brl(subtotal())}</span></div>${co.tipo === 'entrega' ? `<div><span>Taxa de entrega</span><span>${taxa > 0 ? U.brl(taxa) : 'Grátis'}</span></div>` : ''}<div class="final"><span>Total</span><span>${U.brl(subtotal() + taxa)}</span></div>`;
      $('cok').textContent = 'Confirmar pedido · ' + U.brl(subtotal() + taxa);
      $('campoMesa').hidden = co.tipo !== 'mesa'; $('campoEnd').hidden = co.tipo !== 'entrega'; $('campoTroco').hidden = co.pagamento !== 'dinheiro';
      $('tipos').querySelectorAll('.opt').forEach(b => b.classList.toggle('on', b.dataset.t === co.tipo));
      $('pags').querySelectorAll('.opt').forEach(b => b.classList.toggle('on', b.dataset.p === co.pagamento));
    };
    atualizar();
    $('tipos').onclick = e => { const b = e.target.closest('[data-t]'); if(b && !b.disabled){ co.tipo = b.dataset.t; atualizar(); } };
    $('pags').onclick = e => { const b = e.target.closest('[data-p]'); if(b){ co.pagamento = b.dataset.p; atualizar(); } };
    $('fTel').addEventListener('input', e => { e.target.value = U.mask(e.target.value); });
    $('cvolta').onclick = abrirSacola;
    $('cok').onclick = confirmar;
  }
  function lerCampos(){
    co.mesa = ($('fMesa') || {}).value || co.mesa; co.nome = $('fNome').value.trim(); co.telefone = $('fTel').value.trim();
    co.endereco = ($('fEnd') || {}).value || ''; co.troco = ($('fTroco') || {}).value || '';
  }
  async function confirmar(){
    lerCampos();
    const troco = co.pagamento === 'dinheiro' && co.troco ? Number(String(co.troco).replace(',', '.')) : null;
    const pedido = {
      negocio_id:neg.id, nome:co.nome, telefone:co.telefone, tipo:co.tipo, mesa:co.mesa, endereco:co.endereco, pagamento:co.pagamento, troco_para:troco, observacao:'',
      itens:cart.map(l => ({ item_id:l.item_id, qtd:l.qtd, adicionais:l.adicionais.map(a => a.nome), obs:l.obs }))
    };
    const erroEl = $('cerr'); erroEl.textContent = '';
    try{ FM.calcular(neg, itens, pedido); }catch(e){ erroEl.textContent = e.message; return; }
    const btn = $('cok'); btn.disabled = true; btn.textContent = 'Enviando...';
    try{
      const r = await api.criarPedido(pedido);
      gravar('fm_cliente', { nome:co.nome, telefone:co.telefone, endereco:co.endereco });
      track = { id:r.id, token:r.token, numero:r.numero, total:Number(r.total), subtotal:Number(r.subtotal), taxa:Number(r.taxa), tipo:co.tipo, mesa:co.mesa, endereco:co.endereco,
        pagamento:co.pagamento, nome:co.nome, status:'novo', itens:cart.map(l => ({ nome:l.nome, qtd:l.qtd, adicionais:l.adicionais, obs:l.obs, total:linhaTotal(l) })), criado_em:new Date().toISOString() };
      gravar(kPed(), track); cart = []; apagar(kCart());
      abrirTracking(true); iniciarTracking();
    }catch(e){ erroEl.textContent = e.message || 'Não foi possível enviar o pedido.'; btn.disabled = false; atualizar2(btn); }
  }
  function atualizar2(btn){ const taxa = co.tipo === 'entrega' ? Number(neg.taxa_entrega || 0) : 0; btn.textContent = 'Confirmar pedido · ' + U.brl(subtotal() + taxa); }

  /* ---------------- acompanhamento ---------------- */
  function rotuloStatus(s){ return { novo:'Recebido', preparando:'Em preparo', pronto:'Pronto', saiu:'Saiu para entrega', entregue:'Entregue', cancelado:'Cancelado' }[s] || s; }
  function mensagemStatus(t){
    return ({
      novo:'Recebemos o seu pedido! Aguarde a confirmação do restaurante.',
      preparando:'Estamos preparando o seu pedido com carinho.',
      pronto: t.tipo === 'entrega' ? 'Seu pedido está pronto e já vai sair para entrega.' : t.tipo === 'mesa' ? 'Seu pedido está pronto! Já vai para a sua mesa.' : 'Seu pedido está pronto para retirada!',
      saiu:'Seu pedido saiu para entrega!',
      entregue:'Pedido finalizado. Bom apetite!',
      cancelado:'O pedido foi cancelado. Fale com o estabelecimento se precisar.'
    })[t.status] || '';
  }
  function passos(t){
    const nomes = t.tipo === 'entrega' ? ['Recebido', 'Preparando', t.status === 'pronto' ? 'Pronto, saindo em instantes' : 'Saiu para entrega', 'Entregue'] : ['Recebido', 'Preparando', 'Pronto', 'Entregue'];
    const idx = { novo:0, preparando:1, pronto:2, saiu:2, entregue:4 }[t.status] ?? 0;
    return nomes.map((n, i) => `<li class="${i < idx ? 'done' : i === idx ? 'cur' : ''}"><span class="bol">${i < idx ? '✓' : i + 1}</span>${U.esc(n)}</li>`).join('');
  }
  function resumoPedido(t){
    return `<div class="box res"><h4>Resumo</h4><ul>${t.itens.map(i => `<li><span>${i.qtd}x ${U.esc(i.nome)}${i.adicionais.length ? `<small>+ ${i.adicionais.map(a => U.esc(a.nome)).join(', ')}</small>` : ''}${i.obs ? `<small>“${U.esc(i.obs)}”</small>` : ''}</span><b>${U.brl(i.total)}</b></li>`).join('')}
      ${t.taxa > 0 ? `<li><span>Taxa de entrega</span><b>${U.brl(t.taxa)}</b></li>` : ''}<li style="border-top:1px solid var(--bd);margin-top:6px;padding-top:10px"><span><b>Total</b></span><b>${U.brl(t.total)}</b></li></ul></div>`;
  }
  function pixBox(t){
    if(t.pagamento !== 'pix' || !neg.pix_chave || FINAL.includes(t.status)) return '';
    const payload = FM.pix({ chave:neg.pix_chave, nome:neg.nome, cidade:neg.cidade || 'Brasil', valor:t.total, txid:'FM' + t.numero });
    return `<div class="box pixbox"><h4>Pague com Pix</h4><div class="qr">${FM.qrSvg(payload)}</div><code id="pixcode">${U.esc(payload)}</code><button class="btn primary sm" id="pixcopia">Copiar Pix copia e cola</button><p class="muted" style="font-size:.78rem;margin-top:10px">Pague agora ou na hora da ${t.tipo === 'entrega' ? 'entrega' : 'retirada'}, como combinado com o estabelecimento.</p></div>`;
  }
  function msgZap(t){
    const il = t.itens.map(i => `• ${i.qtd}x ${i.nome}${i.adicionais.length ? ' (+ ' + i.adicionais.map(a => a.nome).join(', ') + ')' : ''}`).join('\n');
    const onde = t.tipo === 'entrega' ? 'Entrega: ' + t.endereco : t.tipo === 'mesa' ? 'Mesa ' + t.mesa : 'Retirada no balcão';
    return `Olá! Fiz o pedido *#${t.numero}* pelo cardápio digital.\n${il}\n${onde}\nPagamento: ${FM.PAGAMENTOS[t.pagamento]}\nTotal: ${U.brl(t.total)}`;
  }
  function abrirTracking(novo){
    if(!track) return;
    const t = track, ok = t.status !== 'cancelado';
    sheet(`
      <div class="sbody">
        <div class="tr-head"><div class="tr-ic ${ok ? '' : 'bad'}" id="trIc">${ok ? '✓' : '✕'}</div><h2>${novo ? 'Pedido enviado!' : 'Pedido'} #${t.numero}</h2><p id="trMsg">${U.esc(mensagemStatus(t))}</p></div>
        ${t.status === 'cancelado' ? '' : `<ol class="steps" id="trSteps">${passos(t)}</ol>`}
        <div id="trPix">${pixBox(t)}</div>
        ${resumoPedido(t)}
      </div>
      <div class="sfoot">${neg.whatsapp ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/${U.esc(neg.whatsapp)}?text=${encodeURIComponent(msgZap(t))}">💬 WhatsApp</a>` : ''}<button class="btn primary full" id="trNovo">${FINAL.includes(t.status) ? 'Fazer novo pedido' : 'Continuar vendo o cardápio'}</button></div>`, 'track');
    const pc = $('pixcopia'); if(pc) pc.onclick = () => U.copiar($('pixcode').textContent, 'Pix copia e cola copiado!');
    $('trNovo').onclick = fechar;
  }
  function aplicarStatus(status){
    if(!track || track.status === status) return;
    track.status = status; gravar(kPed(), track);
    if(navigator.vibrate) try{ navigator.vibrate([120, 60, 120]); }catch(e){}
    if(sheetAberto === 'track'){
      const t = track;
      $('trMsg').textContent = mensagemStatus(t);
      const s = $('trSteps'); if(s) s.innerHTML = passos(t); else if(t.status !== 'cancelado') abrirTracking();
      if($('trPix')) $('trPix').innerHTML = pixBox(t);
      const pc = $('pixcopia'); if(pc) pc.onclick = () => U.copiar($('pixcode').textContent, 'Pix copia e cola copiado!');
      if($('trIc')){ $('trIc').className = 'tr-ic ' + (t.status === 'cancelado' ? 'bad' : ''); $('trIc').textContent = t.status === 'cancelado' ? '✕' : '✓'; }
      if(FINAL.includes(t.status)) $('trNovo').textContent = 'Fazer novo pedido';
    }
    renderBarras();
    if(FINAL.includes(status)) pararPoll();
  }
  function limparTrack(){ track = null; apagar(kPed()); pararPoll(); renderBarras(); }
  function pararPoll(){ if(poll){ clearInterval(poll); poll = null; } }
  async function conferir(){
    if(!track) return;
    try{ const r = await api.statusPedido(track.id, track.token); if(r) aplicarStatus(r.status); else if(Date.now() - new Date(track.criado_em) > 86400000) limparTrack(); }catch(e){}
  }
  function iniciarTracking(){
    renderBarras();
    if(!track || FINAL.includes(track.status)) return;
    pararPoll(); conferir(); poll = setInterval(conferir, 4000);
  }
  if(FM.modo === 'demo' && api.ouvirMudancas) api.ouvirMudancas(m => {
    if(m && m.t === 'mudou' && track && m.pedido && m.pedido.id === track.id) aplicarStatus(m.pedido.status);
    if(m && (m.t === 'cardapio' || m.t === 'config' || m.t === 'reset')) location.reload();
  });
  document.addEventListener('visibilitychange', () => { if(!document.hidden) conferir(); });

  carregar();
})();
