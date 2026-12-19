/* =====================================================================
   ForgeMenu - núcleo (utilitários, Pix, QR e camada de dados)
   Autor: Lucas da Conceição

   Dois "backends" com a mesma API:
   - demo:      dados no navegador (localStorage), com sincronização em tempo
                real entre abas/janelas via BroadcastChannel.
   - supabase:  banco de verdade, regras de segurança (RLS) e Realtime.
   ===================================================================== */
(function(){
  'use strict';
  const CFG = window.FM_CONFIG || {};
  const qs = new URLSearchParams(location.search);

  /* ---------------- utilitários ---------------- */
  const U = {};
  U.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  U.brl = n => Number(n || 0).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
  U.uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  U.slug = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'meu-negocio';
  U.digits = t => String(t || '').replace(/\D/g, '');
  U.fone = t => { let d = U.digits(t); if(d.length <= 11) d = '55' + d; return d; };
  U.mask = v => {
    const d = U.digits(v).slice(0, 11);
    if(d.length > 6) return `(${d.slice(0,2)}) ${d.slice(2, d.length > 10 ? 7 : 6)}-${d.slice(d.length > 10 ? 7 : 6)}`;
    if(d.length > 2) return `(${d.slice(0,2)}) ${d.slice(2)}`;
    return d;
  };
  U.foneBonito = n => { const d = U.digits(n).replace(/^55/, ''); return d.length >= 10 ? U.mask(d) : n; };
  U.min = iso => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  U.hora = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' });
  U.dia = iso => new Date(iso).toLocaleDateString('pt-BR', { day:'2-digit', month:'2-digit' });
  U.norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.inicioDoDia = (d = new Date()) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  U.toast = m => {
    let t = document.getElementById('toast');
    if(!t){ t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.classList.add('show'); clearTimeout(U.toast.t); U.toast.t = setTimeout(() => t.classList.remove('show'), 2800);
  };
  U.copiar = (texto, msg) => (navigator.clipboard ? navigator.clipboard.writeText(texto) : Promise.reject()).then(() => U.toast(msg || 'Copiado!'), () => U.toast('Copie manualmente: ' + texto));

  // cor da marca do estabelecimento -> variáveis CSS
  U.tema = hex => {
    const padrao = '#ff6a2b';
    hex = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex : padrao;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const claro = c => Math.round(c + (255 - c) * .3);
    const cor2 = hex.toLowerCase() === padrao ? '#ffb020' : '#' + [claro(r), claro(g), claro(b)].map(c => c.toString(16).padStart(2, '0')).join('');
    const s = document.documentElement.style;
    s.setProperty('--cor', hex); s.setProperty('--cor2', cor2); s.setProperty('--cor-rgb', `${r},${g},${b}`);
  };

  /* ---------------- Pix (BR Code estático) ---------------- */
  function crc16(str){
    let crc = 0xFFFF;
    for(let i = 0; i < str.length; i++){
      crc ^= str.charCodeAt(i) << 8;
      for(let j = 0; j < 8; j++){ crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1); crc &= 0xFFFF; }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  function pix({ chave, nome, cidade, valor, txid }){
    const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
    const limpo = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    const conta = f('00', 'br.gov.bcb.pix') + f('01', String(chave).trim());
    let p = f('00', '01') + f('01', '11') + f('26', conta) + f('52', '0000') + f('53', '986')
      + (valor > 0 ? f('54', Number(valor).toFixed(2)) : '')
      + f('58', 'BR')
      + f('59', (limpo(nome).slice(0, 25) || 'LOJA').toUpperCase())
      + f('60', (limpo(cidade || 'BRASIL').slice(0, 15) || 'BRASIL').toUpperCase())
      + f('62', f('05', (String(txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25)) || '***'));
    p += '6304';
    return p + crc16(p);
  }

  /* ---------------- QR Code (SVG) ---------------- */
  function qrSvg(texto, { cor = '#000', fundo = '#fff', margem = 2 } = {}){
    if(typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M'); q.addData(String(texto)); q.make();
    const n = q.getModuleCount(); let d = '';
    for(let r = 0; r < n; r++){
      let c = 0;
      while(c < n){
        if(q.isDark(r, c)){ const s = c; while(c < n && q.isDark(r, c)) c++; d += `M${s + margem} ${r + margem}h${c - s}v1h-${c - s}z`; }
        else c++;
      }
    }
    const t = n + margem * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="${fundo}"/><path d="${d}" fill="${cor}"/></svg>`;
  }

  /* ---------------- regras de pedido (iguais no demo e no banco) ---------------- */
  const STATUS = ['novo', 'preparando', 'pronto', 'saiu', 'entregue', 'cancelado'];
  const TIPOS = { mesa: 'Mesa', retirada: 'Retirada', entrega: 'Entrega' };
  const PAGAMENTOS = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' };

  // monta linhas e totais a partir do cardápio (o preço SEMPRE vem do cardápio, nunca do cliente)
  function calcular(neg, itensCardapio, e){
    if(!neg.aberto) throw new Error('O estabelecimento está fechado no momento.');
    if(String(e.nome || '').trim().length < 2) throw new Error('Informe o seu nome.');
    if(U.digits(e.telefone).length < 10) throw new Error('Informe um telefone válido com DDD.');
    if(!TIPOS[e.tipo]) throw new Error('Escolha como quer receber o pedido.');
    if(!neg['aceita_' + e.tipo]) throw new Error('Este tipo de pedido não está disponível.');
    if(e.tipo === 'mesa' && !String(e.mesa || '').trim()) throw new Error('Informe o número da mesa.');
    if(e.tipo === 'entrega' && String(e.endereco || '').trim().length < 6) throw new Error('Informe o endereço de entrega.');
    if(!PAGAMENTOS[e.pagamento]) throw new Error('Escolha a forma de pagamento.');
    if(!Array.isArray(e.itens) || !e.itens.length) throw new Error('A sacola está vazia.');
    let subtotal = 0; const lista = [];
    for(const l of e.itens){
      const it = itensCardapio.find(x => x.id === l.item_id);
      if(!it || !it.disponivel) throw new Error('Um dos itens não está mais disponível.');
      const qtd = Math.max(1, Math.min(50, parseInt(l.qtd, 10) || 1));
      const ads = []; let extra = 0;
      for(const nome of (l.adicionais || [])){
        const a = (it.adicionais || []).find(x => x.nome === nome);
        if(a){ ads.push({ nome: a.nome, preco: Number(a.preco) || 0 }); extra += Number(a.preco) || 0; }
      }
      const total = (Number(it.preco) + extra) * qtd; subtotal += total;
      lista.push({ item_id: it.id, nome: it.nome, qtd, preco_unit: Number(it.preco), adicionais: ads, obs: String(l.obs || '').slice(0, 200), total });
    }
    if(subtotal < Number(neg.pedido_minimo || 0)) throw new Error('O pedido mínimo é ' + U.brl(neg.pedido_minimo) + '.');
    const taxa = e.tipo === 'entrega' ? Number(neg.taxa_entrega || 0) : 0;
    const total = subtotal + taxa;
    if(e.pagamento === 'dinheiro' && e.troco_para && Number(e.troco_para) < total) throw new Error('O valor para troco é menor que o total.');
    return { lista, subtotal, taxa, total };
  }

  /* ---------------- cardápio de exemplo (hamburgueria fictícia) ---------------- */
  const ADD_BURGER = [{ nome:'Bacon crocante', preco:4 }, { nome:'Queijo extra', preco:3 }, { nome:'Ovo', preco:2.5 }, { nome:'Molho especial', preco:2 }];
  const EXEMPLO = [
    { nome:'Burgers', itens:[
      { nome:'Forja Clássico', descricao:'Smash de 90 g, cheddar derretido, picles, cebola e molho da casa no pão brioche.', preco:28.9, emoji:'🍔', destaque:true, adicionais:ADD_BURGER },
      { nome:'Duplo Brasa', descricao:'Dois smashes de 90 g, dobro de cheddar, cebola caramelizada e maionese defumada.', preco:36.9, emoji:'🍔', destaque:true, adicionais:ADD_BURGER },
      { nome:'Bacon Crocante', descricao:'Hambúrguer de 150 g, muito bacon crocante, queijo prato e barbecue.', preco:34.9, emoji:'🥓', adicionais:ADD_BURGER },
      { nome:'Frango Crispy', descricao:'Filé de frango empanado, alface americana, tomate e maionese de ervas.', preco:31.9, emoji:'🍗', adicionais:ADD_BURGER },
      { nome:'Veggie Grelhado', descricao:'Burger de grão-de-bico e legumes, rúcula, tomate seco e creme de alho.', preco:29.9, emoji:'🥬', adicionais:[{ nome:'Queijo extra', preco:3 }] }
    ]},
    { nome:'Combos', itens:[
      { nome:'Combo Clássico', descricao:'Forja Clássico + batata frita média + refrigerante lata.', preco:42.9, emoji:'🍟', destaque:true, adicionais:[] },
      { nome:'Combo Duplo', descricao:'Duplo Brasa + batata frita grande + refrigerante lata.', preco:54.9, emoji:'🍟', adicionais:[] }
    ]},
    { nome:'Porções', itens:[
      { nome:'Batata Frita', descricao:'Porção crocante com sal e páprica defumada.', preco:18.9, emoji:'🍟', adicionais:[{ nome:'Cheddar e bacon', preco:6 }] },
      { nome:'Onion Rings', descricao:'Anéis de cebola empanados, com molho barbecue.', preco:21.9, emoji:'🧅', adicionais:[] },
      { nome:'Nuggets (10 un.)', descricao:'Nuggets de frango crocantes com molho à escolha.', preco:22.9, emoji:'🍗', adicionais:[] }
    ]},
    { nome:'Bebidas', itens:[
      { nome:'Refrigerante lata', descricao:'Lata de 350 ml, gelada.', preco:6.5, emoji:'🥤', adicionais:[] },
      { nome:'Suco natural', descricao:'Laranja, limão ou maracujá. 400 ml.', preco:9.9, emoji:'🍊', adicionais:[] },
      { nome:'Milkshake', descricao:'Chocolate, morango ou ovomaltine. 400 ml.', preco:19.9, emoji:'🥛', destaque:true, adicionais:[{ nome:'Chantilly', preco:2 }] },
      { nome:'Água sem gás', descricao:'Garrafa de 500 ml.', preco:4, emoji:'💧', adicionais:[] }
    ]},
    { nome:'Sobremesas', itens:[
      { nome:'Brownie com sorvete', descricao:'Brownie quentinho, sorvete de creme e calda de chocolate.', preco:17.9, emoji:'🍫', adicionais:[{ nome:'Calda extra', preco:2 }] },
      { nome:'Churros recheado', descricao:'Três churros com doce de leite e açúcar com canela.', preco:15.9, emoji:'🍩', adicionais:[] }
    ]}
  ];

  /* =================================================================
     BACKEND DEMO (localStorage + BroadcastChannel)
     ================================================================= */
  const LS = 'fm_demo_v1';
  const canal = ('BroadcastChannel' in window) ? new BroadcastChannel('forgemenu-demo') : null;
  const avisar = msg => { try{ canal && canal.postMessage(msg); }catch(e){} };

  function semear(){
    const neg = {
      id:'demo-negocio', owner_id:'demo-user', nome:'Brasa & Forja Burger', slug:'demo',
      descricao:'Smash burgers artesanais, batata crocante e milkshake de verdade.',
      whatsapp: (CFG.empresa && CFG.empresa.whatsapp) || '5514982198970', cor:'#ff6a2b', logo_url:'',
      endereco:'Rua das Brasas, 120, Centro', cidade:'Ourinhos', aberto:true,
      taxa_entrega:6, pedido_minimo:20, aceita_mesa:true, aceita_retirada:true, aceita_entrega:true,
      pix_chave:'demo@forgemenu.com', tempo_estimado:'30 a 45 min', criado_em:new Date().toISOString()
    };
    const categorias = [], itens = []; let io = 0;
    EXEMPLO.forEach((c, ci) => {
      const cat = { id:'cat-' + ci, negocio_id:neg.id, nome:c.nome, ordem:ci };
      categorias.push(cat);
      c.itens.forEach(i => itens.push({ id:'it-' + (io++), negocio_id:neg.id, categoria_id:cat.id, nome:i.nome, descricao:i.descricao, preco:i.preco,
        imagem_url:'', emoji:i.emoji, disponivel:true, destaque:!!i.destaque, ordem:io, adicionais:i.adicionais || [] }));
    });
    const d = { negocio:neg, categorias, itens, pedidos:[], seq:0 };

    // histórico dos últimos 14 dias, para os relatórios já nascerem "vivos"
    const nomes = ['Ana','Bruno','Carla','Diego','Eduarda','Felipe','Gabriela','Henrique','Isabela','João','Karen','Lucas','Mariana','Nicolas','Olívia','Pedro','Rafaela','Samuel','Tatiane','Vitor'];
    const sob = ['Silva','Souza','Costa','Oliveira','Lima','Pereira','Rocha','Alves','Nunes','Dias'];
    const horas = [11,12,12,12,13,13,14,18,19,19,20,20,20,21,21,22];
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const agora = new Date(); const lote = [];
    for(let dd = 13; dd >= 0; dd--){
      const base = new Date(); base.setHours(0,0,0,0); base.setDate(base.getDate() - dd);
      const fds = [0, 5, 6].includes(base.getDay());
      const n = 6 + Math.floor(Math.random() * 7) + (fds ? 5 : 0);
      for(let k = 0; k < n; k++){
        const t = new Date(base); t.setHours(pick(horas), Math.floor(Math.random() * 60), Math.floor(Math.random() * 60));
        if(t > new Date(agora.getTime() - 30 * 60000)) continue;
        lote.push(t);
      }
    }
    lote.sort((a, b) => a - b);
    lote.forEach(t => {
      const sorte = Math.random();
      const tipo = sorte < .45 ? 'entrega' : sorte < .72 ? 'retirada' : 'mesa';
      const q = 1 + Math.floor(Math.random() * 3); const linhas = []; const usados = new Set();
      for(let i = 0; i < q; i++){
        const it = pick(itens); if(usados.has(it.id)) continue; usados.add(it.id);
        linhas.push({ item_id:it.id, qtd:1 + (Math.random() < .25 ? 1 : 0), adicionais:(it.adicionais.length && Math.random() < .35) ? [it.adicionais[0].nome] : [] });
      }
      const pag = pick(['pix','pix','cartao','dinheiro']);
      try{
        const c = calcular(neg, itens, { nome:'Cliente Demo', telefone:'14999999999', tipo, mesa:'1', endereco:'Rua A, 1', pagamento:pag, itens:linhas });
        d.pedidos.push({ id:U.uid(), numero:++d.seq, negocio_id:neg.id, token:U.uid(),
          cliente_nome: pick(nomes) + ' ' + pick(sob), cliente_telefone:'5514' + '9' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
          tipo, mesa: tipo === 'mesa' ? String(1 + Math.floor(Math.random() * 12)) : '', endereco: tipo === 'entrega' ? 'Rua das Flores, ' + (10 + Math.floor(Math.random() * 400)) + ', Centro' : '',
          pagamento:pag, troco_para:null, observacao:'', itens:c.lista, subtotal:c.subtotal, taxa:c.taxa, total:c.total,
          status: Math.random() < .04 ? 'cancelado' : 'entregue', criado_em:t.toISOString(), atualizado_em:new Date(t.getTime() + 35 * 60000).toISOString() });
      }catch(e){ if(window.__fmdbg) console.warn('seed',e.message); }
    });

    // três pedidos "ao vivo" para o painel não nascer vazio
    [['novo', 2, 'Marcos Andrade', 'entrega', 'Rua dos Ipês, 45, Jardim Paulista'], ['preparando', 9, 'Juliana Prado', 'retirada', ''], ['pronto', 14, 'Rafael Mota', 'mesa', '']].forEach(([st, m, nome, tipo, end]) => {
      const linhas = st === 'novo' ? [{ item_id:'it-0', qtd:2, adicionais:['Bacon crocante'] }, { item_id:'it-9', qtd:1, adicionais:[] }] : st === 'preparando' ? [{ item_id:'it-5', qtd:1, adicionais:[] }, { item_id:'it-12', qtd:2, adicionais:[] }] : [{ item_id:'it-1', qtd:1, adicionais:[] }];
      const c = calcular(neg, itens, { nome, telefone:'14999990000', tipo, mesa:'7', endereco:end, pagamento:'pix', itens:linhas });
      const t = new Date(Date.now() - m * 60000);
      d.pedidos.push({ id:U.uid(), numero:++d.seq, negocio_id:neg.id, token:U.uid(), cliente_nome:nome, cliente_telefone:'5514999990000', tipo, mesa: tipo === 'mesa' ? '7' : '',
        endereco:end, pagamento:'pix', troco_para:null, observacao: st === 'novo' ? 'Sem cebola no Forja Clássico, por favor.' : '', itens:c.lista, subtotal:c.subtotal, taxa:c.taxa, total:c.total,
        status:st, criado_em:t.toISOString(), atualizado_em:t.toISOString() });
    });
    return d;
  }
  function lerDemo(){
    try{ const d = JSON.parse(localStorage.getItem(LS)); if(d && d.negocio) return d; }catch(e){}
    const d = semear(); gravarDemo(d); return d;
  }
  function gravarDemo(d){ try{ localStorage.setItem(LS, JSON.stringify(d)); }catch(e){ U.toast('Memória do navegador cheia. Remova imagens grandes.'); } }

  const demo = {
    modo:'demo',
    async sessao(){ return { id:'demo-user', email:'demo@forgemenu.com' }; },
    async entrar(){ return this.sessao(); }, async cadastrar(){ return this.sessao(); }, async sair(){},
    async getNegocio(slug){ const d = lerDemo(); return slug === 'demo' || slug === d.negocio.slug ? d.negocio : null; },
    async meuNegocio(){ return lerDemo().negocio; },
    async salvarNegocio(o){ const d = lerDemo(); d.negocio = { ...d.negocio, ...o, id:d.negocio.id }; gravarDemo(d); avisar({ t:'config' }); return d.negocio; },
    async getCardapio(){ const d = lerDemo(); return { categorias:d.categorias.slice().sort((a, b) => a.ordem - b.ordem), itens:d.itens }; },
    async salvarCategoria(c){ const d = lerDemo(); if(c.id){ const x = d.categorias.find(y => y.id === c.id); if(x) Object.assign(x, c); } else { c.id = U.uid(); c.negocio_id = d.negocio.id; c.ordem = c.ordem ?? d.categorias.length; d.categorias.push(c); } gravarDemo(d); avisar({ t:'cardapio' }); return c; },
    async excluirCategoria(id){ const d = lerDemo(); d.categorias = d.categorias.filter(c => c.id !== id); d.itens = d.itens.filter(i => i.categoria_id !== id); gravarDemo(d); avisar({ t:'cardapio' }); },
    async salvarItem(i){ const d = lerDemo(); if(i.id){ const x = d.itens.find(y => y.id === i.id); if(x) Object.assign(x, i); } else { i.id = U.uid(); i.negocio_id = d.negocio.id; i.ordem = Date.now() % 1e9; d.itens.push(i); } gravarDemo(d); avisar({ t:'cardapio' }); return i; },
    async excluirItem(id){ const d = lerDemo(); d.itens = d.itens.filter(i => i.id !== id); gravarDemo(d); avisar({ t:'cardapio' }); },
    async carregarExemplo(){
      const d = lerDemo(); const novo = semear();
      d.categorias = novo.categorias; d.itens = novo.itens; gravarDemo(d); avisar({ t:'cardapio' });
    },
    async uploadImagem(blob){ return new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(blob); }); },
    async criarPedido(e){
      const d = lerDemo(); const c = calcular(d.negocio, d.itens, e);
      const recentes = d.pedidos.filter(p => p.cliente_telefone === U.fone(e.telefone) && Date.now() - new Date(p.criado_em) < 600000).length;
      if(recentes >= 5) throw new Error('Muitos pedidos em sequência. Aguarde alguns minutos.');
      const p = { id:U.uid(), numero:++d.seq, negocio_id:d.negocio.id, token:U.uid(), cliente_nome:e.nome.trim(), cliente_telefone:U.fone(e.telefone),
        tipo:e.tipo, mesa: e.tipo === 'mesa' ? String(e.mesa).trim() : '', endereco: e.tipo === 'entrega' ? String(e.endereco).trim() : '',
        pagamento:e.pagamento, troco_para: e.pagamento === 'dinheiro' && e.troco_para ? Number(e.troco_para) : null, observacao:String(e.observacao || '').slice(0, 300),
        itens:c.lista, subtotal:c.subtotal, taxa:c.taxa, total:c.total, status:'novo', criado_em:new Date().toISOString(), atualizado_em:new Date().toISOString() };
      d.pedidos.push(p); gravarDemo(d); avisar({ t:'novo', pedido:p });
      return { id:p.id, numero:p.numero, token:p.token, subtotal:p.subtotal, taxa:p.taxa, total:p.total };
    },
    async statusPedido(id, token){
      const p = lerDemo().pedidos.find(x => x.id === id && x.token === token); if(!p) return null;
      return { numero:p.numero, status:p.status, total:p.total, tipo:p.tipo, atualizado_em:p.atualizado_em, criado_em:p.criado_em };
    },
    async pedidos(negId, desdeISO){ return lerDemo().pedidos.filter(p => p.criado_em >= desdeISO).sort((a, b) => b.numero - a.numero); },
    async atualizarStatus(id, status){
      const d = lerDemo(); const p = d.pedidos.find(x => x.id === id); if(!p) throw new Error('Pedido não encontrado');
      p.status = status; p.atualizado_em = new Date().toISOString(); gravarDemo(d); avisar({ t:'mudou', pedido:p }); return p;
    },
    assinarPedidos(negId, cb){
      const ouvir = m => { const x = m.data || m; if(x && x.pedido && (x.t === 'novo' || x.t === 'mudou')) cb(x.t, x.pedido); };
      if(canal) canal.addEventListener('message', ouvir);
      return () => { if(canal) canal.removeEventListener('message', ouvir); };
    },
    ouvirMudancas(cb){ if(canal) canal.addEventListener('message', m => cb(m.data)); },
    resetDemo(){ try{ localStorage.removeItem(LS); Object.keys(localStorage).filter(k => /^fm_(cart|pedido)_/.test(k)).forEach(k => localStorage.removeItem(k)); }catch(e){} avisar({ t:'reset' }); }
  };

  /* =================================================================
     BACKEND SUPABASE
     ================================================================= */
  function criarSupabase(){
    const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
    const ok = ({ data, error }) => { if(error) throw new Error(error.message || 'Erro de comunicação'); return data; };
    return {
      modo:'supabase', sb,
      async sessao(){ const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
      async entrar(email, senha){ const { data, error } = await sb.auth.signInWithPassword({ email, password:senha }); if(error) throw new Error('E-mail ou senha incorretos.'); return data.user; },
      async cadastrar(email, senha){ const { data, error } = await sb.auth.signUp({ email, password:senha }); if(error) throw new Error(error.message); return data.session ? data.user : null; },
      async sair(){ await sb.auth.signOut(); },
      async getNegocio(slug){ return ok(await sb.from('fm_negocios').select('*').eq('slug', slug).maybeSingle()); },
      async meuNegocio(){ const u = await this.sessao(); if(!u) return null; return ok(await sb.from('fm_negocios').select('*').eq('owner_id', u.id).maybeSingle()); },
      async salvarNegocio(o){
        const { id, owner_id, criado_em, ...campos } = o;
        if(id) return ok(await sb.from('fm_negocios').update(campos).eq('id', id).select().single());
        return ok(await sb.from('fm_negocios').insert(campos).select().single());
      },
      async getCardapio(negId){
        const [c, i] = await Promise.all([
          sb.from('fm_categorias').select('*').eq('negocio_id', negId).order('ordem'),
          sb.from('fm_itens').select('*').eq('negocio_id', negId).order('ordem')
        ]);
        return { categorias: ok(c) || [], itens: ok(i) || [] };
      },
      async salvarCategoria(c){
        if(c.id){ const { id, ...campos } = c; return ok(await sb.from('fm_categorias').update(campos).eq('id', id).select().single()); }
        return ok(await sb.from('fm_categorias').insert(c).select().single());
      },
      async excluirCategoria(id){ ok(await sb.from('fm_categorias').delete().eq('id', id)); },
      async salvarItem(i){
        if(i.id){ const { id, ...campos } = i; return ok(await sb.from('fm_itens').update(campos).eq('id', id).select().single()); }
        return ok(await sb.from('fm_itens').insert(i).select().single());
      },
      async excluirItem(id){ ok(await sb.from('fm_itens').delete().eq('id', id)); },
      async carregarExemplo(negId){
        const velhas = await sb.from('fm_categorias').select('id').eq('negocio_id', negId); ok(velhas);
        if(velhas.data && velhas.data.length) ok(await sb.from('fm_categorias').delete().eq('negocio_id', negId));
        const cats = ok(await sb.from('fm_categorias').insert(EXEMPLO.map((c, i) => ({ negocio_id:negId, nome:c.nome, ordem:i }))).select());
        const linhas = [];
        EXEMPLO.forEach((c, ci) => { const cat = cats.find(x => x.nome === c.nome); c.itens.forEach((i, k) => linhas.push({ negocio_id:negId, categoria_id:cat.id, nome:i.nome, descricao:i.descricao, preco:i.preco, emoji:i.emoji, destaque:!!i.destaque, disponivel:true, ordem:ci * 100 + k, adicionais:i.adicionais || [] })); });
        ok(await sb.from('fm_itens').insert(linhas));
      },
      async uploadImagem(blob){
        const u = await this.sessao(); if(!u) throw new Error('Entre na sua conta para enviar imagens.');
        const caminho = `${u.id}/${U.uid()}.jpg`;
        const r = await sb.storage.from('cardapio').upload(caminho, blob, { contentType:'image/jpeg', upsert:false });
        if(r.error) throw new Error(r.error.message);
        return sb.storage.from('cardapio').getPublicUrl(caminho).data.publicUrl;
      },
      async criarPedido(e){
        const r = await sb.rpc('fm_criar_pedido', {
          p_negocio:e.negocio_id, p_nome:e.nome, p_telefone:e.telefone, p_tipo:e.tipo, p_mesa:e.mesa || '', p_endereco:e.endereco || '',
          p_pagamento:e.pagamento, p_troco:e.troco_para || null, p_obs:e.observacao || '',
          p_itens:e.itens.map(l => ({ item_id:l.item_id, qtd:l.qtd, adicionais:l.adicionais || [], obs:l.obs || '' }))
        });
        return ok(r);
      },
      async statusPedido(id, token){ return ok(await sb.rpc('fm_status_pedido', { p_id:id, p_token:token })); },
      async pedidos(negId, desdeISO){ return ok(await sb.from('fm_pedidos').select('*').eq('negocio_id', negId).gte('criado_em', desdeISO).order('numero', { ascending:false }).limit(3000)) || []; },
      async atualizarStatus(id, status){ return ok(await sb.from('fm_pedidos').update({ status }).eq('id', id).select().single()); },
      assinarPedidos(negId, cb){
        const ch = sb.channel('fm-pedidos-' + negId)
          .on('postgres_changes', { event:'INSERT', schema:'public', table:'fm_pedidos', filter:'negocio_id=eq.' + negId }, p => cb('novo', p.new))
          .on('postgres_changes', { event:'UPDATE', schema:'public', table:'fm_pedidos', filter:'negocio_id=eq.' + negId }, p => cb('mudou', p.new))
          .subscribe();
        return () => { try{ sb.removeChannel(ch); }catch(e){} };
      },
      ouvirMudancas(){}
    };
  }

  /* ---------------- escolha do backend ---------------- */
  const configurado = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);
  const forcaDemo = qs.has('demo') || qs.get('n') === 'demo';
  const api = (configurado && !forcaDemo) ? criarSupabase() : demo;

  window.FM = { cfg:CFG, U, api, pix, qrSvg, crc16, calcular, STATUS, TIPOS, PAGAMENTOS, EXEMPLO, modo:api.modo, configurado, qs };
})();
