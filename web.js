// Versão aberta pelo navegador (iPhone e computador): atalho na tela, uso sem internet e arquivo de lembretes.
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), solto = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  // no iPhone, o atalho guarda os dados separado do Safari: a conta deve ser aberta já pelo ícone
  if (ios && !solto) window.Dica = '<div class="aviso"><b>Antes de entrar, crie o ícone.</b> Toque em Compartilhar, depois em "Adicionar à Tela de Início", e abra a agenda por ele.</div>';
  if (/Android/.test(navigator.userAgent) && !solto) window.Dica = '<div class="aviso">No Android, instale o aplicativo para receber lembretes. <a class="link" href="baixar.html">Instalar</a></div>';
  window.Baixar = { save: async ({ filename, data }) => { const u = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' })), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return { status: 'saved' }; } };
  // voz do navegador. No atalho do iPhone pode não existir: aí vale o microfone do teclado
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (R) window.Voz = {
    ouvir: () => new Promise((ok, nao) => { const r = new R(); let t = '', fim = false, q; r.lang = 'pt-BR'; r.interimResults = false; r.continuous = true; const para = () => { clearTimeout(q); q = setTimeout(() => r.stop(), 3000); }; q = setTimeout(() => r.stop(), 9000);
      const av = document.createElement('dialog'); av.innerHTML = '<div class="f-corpo" style="padding:28px 20px;text-align:center"><h2>Pode falar</h2><p class="sec" style="margin:8px 0 16px">Estou ouvindo. Paro sozinha quando você terminar.</p><button class="bt cheio larga">Terminei</button></div>'; document.body.append(av); av.showModal(); av.querySelector('button').onclick = () => r.stop();
      const fecha = () => { clearTimeout(q); av.close(); av.remove(); }; r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += ' ' + e.results[i][0].transcript; para(); };
      r.onerror = e => { if (fim) return; if (e.error === 'no-speech' || e.error === 'aborted') return; fim = true; fecha(); nao(new Error(/not-allowed|service/.test(e.error) ? 'negado' : 'erro')); }; r.onend = () => { if (fim) return; fim = true; fecha(); ok(t.trim()); }; av.addEventListener('cancel', () => r.stop()); try { r.start(); } catch { fim = true; fecha(); nao(new Error('erro')); } }),
    falar: window.speechSynthesis ? t => { const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; speechSynthesis.cancel(); speechSynthesis.speak(u); } : null
  };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
