/* ForgeMenu landing. Autor: Lucas da Conceição */
(function(){
  var C=window.FM_CONFIG||{}, E=C.empresa||{};
  function zap(msg){return 'https://wa.me/'+(E.whatsapp||'')+'?text='+encodeURIComponent(msg)}
  var msg='Olá! Vi o ForgeMenu e quero um cardápio digital para o meu negócio.';
  ['ctaZap','ctaZap2'].forEach(function(i){var a=document.getElementById(i);if(a)a.href=zap(msg)});
  document.getElementById('ano').textContent=new Date().getFullYear();

  var tipos=['🍔 Hamburgueria','🍕 Pizzaria','🍣 Japonês','☕ Cafeteria','🍰 Confeitaria','🥗 Saudável','🍻 Bar','🌮 Lanchonete','🍝 Restaurante','🍦 Sorveteria','🥐 Padaria','🍗 Espetinho'];
  document.getElementById('marq').innerHTML=tipos.concat(tipos).map(function(t){return '<span>'+t+'</span>'}).join('');

  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  document.getElementById('plans').innerHTML=(C.planos||[]).map(function(p){
    return '<article class="plan'+(p.destaque?' hl':'')+'">'+(p.destaque?'<span class="tag">Mais escolhido</span>':'')+
      '<h3>'+esc(p.nome)+'</h3><p class="res">'+esc(p.resumo)+'</p><div class="pr">'+esc(p.preco)+'<small>'+esc(p.periodo||'')+'</small></div>'+
      '<ul>'+p.itens.map(function(i){return '<li>'+esc(i)+'</li>'}).join('')+'</ul>'+
      '<a class="btn '+(p.destaque?'primary':'ghost')+' full" target="_blank" rel="noopener" href="'+zap('Olá! Tenho interesse no plano '+p.nome+' do ForgeMenu.')+'">Quero o '+esc(p.nome)+'</a></article>';
  }).join('');

  var nav=document.getElementById('nav');
  addEventListener('scroll',function(){nav.classList.toggle('on',scrollY>20)},{passive:true});

  var ph=document.getElementById('phone'),st=document.getElementById('stage');
  if(matchMedia('(hover:hover) and (min-width:901px)').matches){
    st.addEventListener('mousemove',function(e){var r=st.getBoundingClientRect();var x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
      ph.style.transform='rotateY('+(-14+x*22)+'deg) rotateX('+(6-y*16)+'deg)'});
    st.addEventListener('mouseleave',function(){ph.style.transform=''});
  }

  var els=document.querySelectorAll('.steps article,.grid article,.plan,details,.demo-cta .box');
  els.forEach(function(e){e.classList.add('rv')});
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(a){a.forEach(function(x){if(x.isIntersecting){x.target.classList.add('in');io.unobserve(x.target)}})},{threshold:.12});
    els.forEach(function(e){io.observe(e)});
  }else els.forEach(function(e){e.classList.add('in')});
})();
