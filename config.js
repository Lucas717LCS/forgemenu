/* =====================================================================
   ForgeMenu - configuração do produto
   Autor: Lucas da Conceição
   ===================================================================== */
window.FM_CONFIG = {
  produto: 'ForgeMenu',

  /* Supabase (pedidos de verdade). Vazio = o sistema roda em MODO DEMONSTRAÇÃO,
     com dados salvos só no navegador (ótimo para mostrar para clientes). */
  supabaseUrl: '',
  supabaseKey: '',

  /* Quem vende o produto (aparece na página de venda e no rodapé) */
  empresa: {
    nome: 'CSForge',
    site: '',                              // PREENCHER: endereço do site da CSForge
    whatsapp: '5514982198970',
    email: 'lucas13das@gmail.com'
  },

  /* Planos mostrados na página de venda. TROQUE pelos seus valores reais. */
  planos: [
    {
      nome: 'Essencial', preco: 'R$ 59', periodo: '/mês',
      resumo: 'Para começar a receber pedidos digitais.',
      itens: ['Cardápio digital com seu link e QR Code', 'Pedidos em tempo real com alerta sonoro', 'Retirada, mesa e entrega', 'Pix com QR Code e copia e cola', 'Até 80 itens no cardápio'],
      destaque: false
    },
    {
      nome: 'Profissional', preco: 'R$ 99', periodo: '/mês',
      resumo: 'Para quem quer controle total do negócio.',
      itens: ['Tudo do Essencial', 'Relatórios de vendas e horários de pico', 'QR Code individual por mesa', 'Impressão de comanda', 'Itens e adicionais ilimitados', 'Sua marca, cores e logo'],
      destaque: true
    },
    {
      nome: 'Sob medida', preco: 'Consulte', periodo: '',
      resumo: 'Para redes e operações maiores.',
      itens: ['Tudo do Profissional', 'Domínio próprio', 'Integrações e recursos exclusivos', 'Suporte prioritário'],
      destaque: false
    }
  ]
};
