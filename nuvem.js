// Conta própria e sincronização pelo servidor da agenda (Supabase). Só existe no aplicativo próprio, não na versão do Claude.
window.Nuvem = (() => {
  const URL_ = 'https://wrpgvamvzjvbqgsbbzqi.supabase.co', KEY = 'sb_publishable_-J6vRmw6eYvVLWQPaxHX1Q_3qRQH8jd';
  const get = k => { try { return JSON.parse(localStorage.getItem('nuvem.' + k)); } catch { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem('nuvem.' + k) : localStorage.setItem('nuvem.' + k, JSON.stringify(v)); } catch { } };
  let ses = get('sessao'), refresh = null, aoSair = () => {};
  const falha = (code, msg) => Object.assign(new Error(msg || code), { code });
  async function http(path, body, token, method) {
    let r; const ab = new AbortController(), t = setTimeout(() => ab.abort(), 20000);
    try { r = await fetch(URL_ + path, { method: method || 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}), signal: ab.signal }); } catch { throw falha('unavailable'); } finally { clearTimeout(t); }
    let d = null; try { d = await r.json(); } catch { } return { ok: r.ok, status: r.status, d };
  }
  const guarda = d => { ses = { a: d.access_token, r: d.refresh_token, ate: Date.now() + (d.expires_in || 3600) * 1000, id: d.user.id, email: d.user.email }; put('sessao', ses); };
  function expulsa() { ses = null; put('sessao', null); aoSair(); throw falha('sessao'); }
  function renova() {
    return refresh = refresh || (async () => { const r = await http('/auth/v1/token?grant_type=refresh_token', { refresh_token: ses.r }); if (r.ok) return guarda(r.d); if (r.status === 400 || r.status === 401 || r.status === 403) expulsa(); throw falha('unavailable'); })().finally(() => refresh = null);
  }
  async function rpc(f, a) {
    if (!ses) throw falha('sessao'); if (ses.ate - Date.now() < 60000) await renova();
    let r = await http('/rest/v1/rpc/' + f, a, ses.a); if (r.status === 401) { await renova(); r = await http('/rest/v1/rpc/' + f, a, ses.a); }
    if (r.ok) return r.d; const m = r.d && r.d.message || ''; if (/nao_existe/.test(m) || r.status === 403 || (r.d && /^(23|42501)/.test(r.d.code || ''))) throw falha('invalid_argument', m); throw falha(/^(cheio|sem_conta|ultimo)$/.test(m) ? m : 'unavailable', m);
  }
  const ERRO = { email: 'Confira o e-mail.', senha: 'A senha precisa ter pelo menos 8 caracteres.', fraca: 'Essa senha é muito comum. Escolha outra.', nome: 'Escreva o seu nome.', convite: 'Esse código de convite não vale, já foi usado ou venceu.', existe: 'Já existe uma conta com esse e-mail. Toque em Entrar.', codigo: 'O e-mail ou o código de recuperação não confere.', espere: 'Muitas tentativas. Espere 15 minutos.', servidor: 'O servidor não respondeu direito. Tente de novo.' };
  async function conta(b) { const r = await http('/functions/v1/conta', b); if (!r.ok) throw falha('conta', ERRO[r.d && r.d.erro] || ERRO.servidor); return r.d.recuperacao; }
  async function entrar(email, senha) {
    const r = await http('/auth/v1/token?grant_type=password', { email: email.trim().toLowerCase(), password: senha });
    if (!r.ok) throw falha('conta', r.status === 429 ? ERRO.espere : r.status < 500 ? 'E-mail ou senha não conferem.' : ERRO.servidor); guarda(r.d);
  }
  // ---- cópia local do que está no servidor: a agenda abre sem internet
  let loc = null, subs = [], timer = null, lendo = null;
  const ck = () => 'copia2.' + ses.id, abre = () => loc = loc || get(ck()) || { desde: null, docs: {}, grupos: [] };
  const pre = () => 'data/users/' + ses.id, traduz = p => { const i = p.lastIndexOf('/'), c = p.slice(0, i), id = p.slice(i + 1); return [c === pre() + '/lists/ajustes' ? 'ajustes' : c === pre() ? 'itens' : c, id]; };
  const gente = () => [...new Map(abre().grupos.flatMap(g => g.p || []).map(p => [p.i, p])).values()];
  const foto = col => { const c = traduz(col + '/x')[0], l = c === 'pessoas' ? gente().map(p => ({ id: p.i, data: () => ({ nome: p.n }) })) : c === 'grupos' ? loc.grupos.map(g => ({ id: g.g, data: () => g })) : Object.entries(loc.docs).filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })); return { docs: l, metadata: { fromCache: false } }; };
  const avisa = () => subs.forEach(s => s.next(foto(s.col)));
  function ler() {
    if (lendo) return lendo; return lendo = (async () => {
      abre(); const eu = ses.id, d = await rpc('ler2', { p_desde: loc.desde, p_tenho: loc.grupos.map(g => g.g) }); if (!ses || ses.id !== eu) return; const antes = JSON.stringify([loc.docs, loc.grupos]);
      if (!loc.desde) loc.docs = {}; for (const x of d.docs) { const k = x.c + (x.g ? '~' + x.g : '') + '/' + x.i; if (x.x) delete loc.docs[k]; else loc.docs[k] = x.d; } loc.grupos = d.grupos; const meus = new Set(d.grupos.map(g => 'conjunto~' + g.g)); for (const k in loc.docs) if (k.startsWith('conjunto') && !meus.has(k.split('/')[0])) delete loc.docs[k];
      loc.desde = new Date(new Date(d.agora) - 15000).toISOString(); loc.ok = 1; put(ck(), loc); if (api.falhou) { api.falhou = false; api.aoMudarRede(); } if (JSON.stringify([loc.docs, loc.grupos]) !== antes || !api.pronto) { api.pronto = true; avisa(); }
    })().catch(e => { if (e.code !== 'sessao' && !api.falhou) { api.falhou = true; api.aoMudarRede(); } }).finally(() => lendo = null);
  }
  function liga() { if (timer) return; timer = setInterval(() => { if (!document.hidden && ses) ler(); }, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden && ses) ler(); }); addEventListener('online', () => ses && ler()); }
  async function grava(path, tipo, d) { const [c, id] = traduz(path); if (c === 'pessoas') { await rpc('renomear', { p_nome: d.nome }); return; } const [col, g] = c.split('~'); await rpc('gravar2', { p_col: col, p_id: id, p_tipo: tipo, p_d: d || {}, p_grupo: g || (col === 'conjunto' && (abre().grupos[0] || {}).g) || null }); }
  const db = { nuvem: true, doc: p => ({ set: d => grava(p, 'set', d), update: d => grava(p, 'upd', d), upsert: d => grava(p, 'ups', d), delete: () => grava(p, 'del') }), collection: col => ({ onSnapshot(next) { subs.push({ col, next }); abre(); liga(); if (loc.ok) setTimeout(() => next(foto(col)), 0); ler(); return () => {}; } }) };
  const api = { db, rpc, entrar, ler, falhou: false, pronto: false, aoMudarRede() { }, sessao: () => ses, nome: () => { const p = ses && gente().find(p => p.i === ses.id); return p ? p.n : ''; }, grupos: () => abre().grupos,
    criar: async (nome, email, senha, codigo) => { const c = await conta({ acao: 'criar', nome, email, senha, codigo }); await entrar(email, senha); return c; }, recuperar: async (email, codigo, senha) => { const c = await conta({ acao: 'recuperar', email, codigo, senha }); await entrar(email, senha); return c; },
    senha: async nova => { if (ses.ate - Date.now() < 60000) await renova(); const r = await http('/auth/v1/user', { password: nova }, ses.a, 'PUT'); if (!r.ok) throw falha('conta', r.d && r.d.error_code === 'same_password' ? 'A senha nova é igual à atual.' : r.d && r.d.error_code === 'weak_password' ? ERRO.fraca : ERRO.servidor); },
    sair() { const s = ses; if (!s) return; put(ck(), null); put('copia.' + s.id, null); put('sessao', null); ses = null; loc = null; http('/auth/v1/logout?scope=local', {}, s.a).catch(() => {}); }, aoSair: f => aoSair = f };
  return api;
})();
