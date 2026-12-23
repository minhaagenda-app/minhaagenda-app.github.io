// Motor da agenda: datas, feriados, repetição, leitura de texto e lembretes. Sem tela e sem rede.
const Core = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const at = (s, t) => { const [y, m, d] = s.split('-').map(Number), [h, n] = (t || '00:00').split(':').map(Number); return new Date(y, m - 1, d, h, n); };
  const add = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
  const dow = s => at(s).getDay();
  const diff = (a, b) => Math.round((at(b) - at(a)) / 864e5);
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const hhmm = m => { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  const noAcc = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* ---------- feriados ---------- */
  const cacheH = {};
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return y + '-' + pad(mo) + '-' + pad(da);
  }
  function holiday(s) {
    const y = +s.slice(0, 4);
    if (!cacheH[y]) {
      const p = easter(y), f = n => add(p, n);
      cacheH[y] = {
        [y + '-01-01']: 'Ano-Novo', [f(-48)]: 'Carnaval (ponto facultativo)', [f(-47)]: 'Carnaval (ponto facultativo)', [f(-2)]: 'Sexta-feira Santa', [f(60)]: 'Corpus Christi (ponto facultativo)',
        [y + '-04-21']: 'Tiradentes', [y + '-05-01']: 'Dia do Trabalho', [y + '-09-07']: 'Independência', [y + '-10-12']: 'Nossa Senhora Aparecida',
        [y + '-11-02']: 'Finados', [y + '-11-15']: 'Proclamação da República', [y + '-11-20']: 'Consciência Negra', [y + '-12-25']: 'Natal'
      };
    }
    return cacheH[y][s] || null;
  }

  /* ---------- repetição ---------- */
  // rep: {f:'d'|'w'|'m'|'y'|'nth', n?:intervalo, days?:[0-6], nth?:1-5, wd?:0-6, until?:'YYYY-MM-DD'}
  function falls(it, s) {
    if (!it.date) return false;
    const r = it.rep;
    if (!r) return it.date === s;
    if (s < it.date || (r.until && s > r.until)) return false;
    const n = r.n || 1, d = at(s), d0 = at(it.date);
    if (r.f === 'd') return diff(it.date, s) % n === 0;
    if (r.f === 'w') {
      const days = r.days && r.days.length ? r.days : [d0.getDay()];
      if (!days.includes(d.getDay())) return false;
      const w0 = add(it.date, -d0.getDay()), w = add(s, -d.getDay());
      return (diff(w0, w) / 7) % n === 0;
    }
    const months = (d.getFullYear() - d0.getFullYear()) * 12 + d.getMonth() - d0.getMonth();
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (r.f === 'm') return months % n === 0 && d.getDate() === Math.min(r.day || d0.getDate(), last);
    if (r.f === 'y') return d.getMonth() === d0.getMonth() && d.getDate() === Math.min(d0.getDate(), last);
    if (r.f === 'nth') return d.getDay() === r.wd && Math.ceil(d.getDate() / 7) === r.nth;
    return false;
  }
  // Ocorrências de um item num intervalo. key = data original (identifica a ocorrência mesmo se ela foi movida).
  function occ(it, from, to) {
    const out = [], ex = it.ex || {};
    const push = (key, o) => {
      const date = o.date || key;
      if (date < from || date > to) return;
      const time = o.time !== undefined ? o.time : it.time || null, end = o.end !== undefined ? o.end : it.end || null;
      out.push({ id: it.id, key, date, time, end, it, done: (it.done && it.done[key]) || null, moved: !!o.date || o.time !== undefined });
    };
    if (!it.date) return out;
    if (!it.rep) { push(it.date, {}); return out; }
    for (let s = from < it.date ? it.date : from; s <= to; s = add(s, 1)) {
      const e = ex[s];
      if (e && (e.skip || (e.date && e.date !== s))) continue;
      if (falls(it, s)) push(s, e || {});
    }
    for (const k in ex) { const e = ex[k]; if (e && !e.skip && e.date && e.date !== k && falls(it, k)) push(k, e); }
    return out;
  }
  const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || ((a.time ? 1 : 0) - (b.time ? 1 : 0)) || (a.time || '').localeCompare(b.time || '') || a.it.title.localeCompare(b.it.title);
  // days: {data:{off:true}|{keep:[ids]}} esconde a rotina só naquela data
  function list(items, days, from, to) {
    const out = [];
    for (const it of items) for (const o of occ(it, from, to)) {
      const d = days && days[o.date];
      if (it.routine && d && (d.off || d.keep) && !(d.keep || []).includes(it.id) && !o.done) continue;
      out.push(o);
    }
    return out.sort(byTime);
  }
  const span = o => { const a = at(o.date, o.time); let b = o.end ? at(o.date, o.end) : new Date(+a + 30 * 6e4); if (b <= a) b = at(add(o.date, 1), o.end); return [a, b]; };
  function conflicts(items, days, o, skipId) {
    if (!o.date || !o.time) return [];
    const [a, b] = span(o);
    return list(items, days, add(o.date, -1), add(o.date, 1)).filter(x => !(x.it.routine && x.end && span(x)[1] - span(x)[0] >= 144e5)).filter(x => x.time && !x.done && x.id !== skipId && x.it.kind !== 'tarefa').filter(x => { const [c, d] = span(x); return a < d && c < b; });
  }

  /* ---------- leitura de texto ---------- */
  const WD = { domingo: 0, dom: 0, segunda: 1, seg: 1, terca: 2, ter: 2, quarta: 3, qua: 3, quinta: 4, qui: 4, sexta: 5, sex: 5, sabado: 6, sab: 6 };
  const WDR = '(domingo|dom|segunda|seg|terca|ter|quarta|qua|quinta|qui|sexta|sex|sabado|sab)s?(?:-feiras?| feiras?)?', WDL = WDR.replace('(domingo', '(?:domingo');
  const MO = { janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4, maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8, setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12 };
  const MOR = '(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)';
  const NUM = { zero: 0, primeiro: 1, uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, 'vinte e uma': 21, 'vinte e um': 21, 'vinte e duas': 22, 'vinte e dois': 22, 'vinte e tres': 23, 'vinte e quatro': 24, 'vinte e cinco': 25, vinte: 20, trinta: 30, meia: 30, 'quarenta e cinco': 45, quarenta: 40, cinquenta: 50 };
  const NW = Object.keys(NUM).filter(k => k !== 'meia').sort((a, b) => b.length - a.length).join('|'), N1 = '(\\d{1,2}|' + NW + ')', num = x => /^\d+$/.test(x) ? +x : NUM[x];
  const EXAM = /\b(exames?|ultrass?om|ultrassonografia|raio[- ]?x|ressonancia|tomografia|hemograma|ecocardiograma|eletro(cardiograma)?|mamografia|endoscopia|colonoscopia|papanicolau|ergometric[oa]|holter)\b/;
  const APPT = /\b(reuniao|call|consulta|dentista|medic[oa]|retorno|dr\.?|dra\.?|aula|jantar|almoco|visita|vistoria|entrevista|aniversario|festa|show|voo|viagem|ferias|plantao|obra|prova|casamento|missa|culto|treino|academia|terapia|sessao|jogo|trabalho|curso)\b/;
  const B = '(?:^|\\s|\\u0001)', Z = '(?=\\s|$|[,.;!?]|\\u0001)';

  function parse(raw, now, nomes) {
    now = now || new Date();
    const today = iso(now), r = { title: '', kind: 'tarefa', date: null, time: null, end: null, rep: null, rem: null, place: '', fast: null, shared: false, notes: [], alt: null, more: null, auto: false, top: false };
    const flat = s => [...s].map(c => { const x = noAcc(c); return x.length === c.length ? x : c; }).join('');
    const src = raw.replace(/\s+/g, ' ').trim().normalize('NFC'), cut = []; let low = flat(src), m; const whole = low;
    const take = (re, ok) => { if (typeof re === 'string') re = new RegExp(re); const g = new RegExp(re.source, 'g'); let m; while ((m = g.exec(low)) && ok && !ok(m)) g.lastIndex = m.index + 1; if (!m) return null; const lead = m[0].length - m[0].replace(/^[\s\u0001]+/, '').length; cut.push([m.index + lead, m.index + m[0].length]); low = low.slice(0, m.index) + '\u0001'.repeat(m[0].length) + low.slice(m.index + m[0].length); return m; };
    const mk = (y, mo, d) => { const x = new Date(y, mo - 1, d); return x.getMonth() === mo - 1 && x.getDate() === d ? iso(x) : null; };
    const near = (d, mo, y) => { if (y) return mk(y, mo, d); const a = mk(now.getFullYear(), mo, d); return a && a < today ? mk(now.getFullYear() + 1, mo, d) : a; };
    const nextDom = (d, from) => { if (d < 1 || d > 31) return null; const b = at(from || today); for (let i = 0; i < 14; i++) { const y = new Date(b.getFullYear(), b.getMonth() + i, d); if (y.getDate() === d && iso(y) >= (from || today)) return iso(y); } return null; };
    const street = x => !/\b(?:rua|r\.|av\.?|avenida|praca|pca\.?|alameda|al\.|travessa|largo|rodovia|viaduto|bairro|vila|jardim)$/.test(low.slice(0, x.index));
    const yr = y => y ? +y + (y.length === 2 ? 2000 : 0) : 0, bad = () => r.notes.push('Essa data não existe. Confira o dia.');

    // fala natural: tira o chamado, os pedidos ("quero que você coloque na minha agenda") e guarda o que importa
    const nm = (nomes || []).map(n => flat(n).trim().replace(/[^a-z0-9 ]/g, '')).filter(Boolean).join('|');
    if (nm) take('^(?:ei |oi |ola |ok |o )?(?:' + nm + ')' + '(?=[\\s,.!:]|$)[\\s,.!:]*');
    const FIM = '(?=$|[.;]|,? (?:e )?(?:eu |voce |me |quero|gostaria|coloca|coloque|deix|lembr|avis|com \\d|as \\d|dia \\d|amanha|hoje|bem dest|e importante))';
    if ((m = take(B + ',? ?(?:e )?(?:a |o |com )?(?:localizacao|endereco|local)(?: (?:e|eh|fica|sera|vai ser))?,?:? (?:n[oa] |em |a |o )?([^\\u0001]+?)' + FIM) || take(B + ',? ?(?:e )?(?:fica|vai ser|sera) (?:n[oa]|em) ([^\\u0001]+?)' + FIM))) { const i = m.index + m[0].lastIndexOf(m[1]); r.place = src.slice(i, i + m[1].length).trim().replace(/^./, c => c.toUpperCase()); }
    if (take(B + ',? ?(?:e )?(?:(?:quero|gostaria) que (?:voce )?)?(?:(?:coloque|coloca|deixe|deixa|marque|marca) (?:la |isso |ai |ele |ela )*)?(?:bem |muito )?(?:destacad[oa]|em destaque)' + Z) || take(B + ',? ?(?:e |que )?(?:e |muito |super )*(?:importante|urgente)' + Z)) r.top = true;
    while (take(B + ',? ?(?:e )?(?:(?:tambem|que|quero|gostaria|voce) )*(?:me )?(?:lembr(?:e|a|ar)|avis(?:e|a|ar))(?:-me)? (?:tambem )?(?:no dia anterior|na vespera|no dia antes)' + Z)) r.rem = [...(r.rem || []), 1440];
    const VERB = '(?:colo(?:que|ca|car)|adicion(?:e|a|ar)|anot(?:e|a|ar)|mar(?:que|ca|car)|agend(?:e|a|ar)|bot(?:e|a|ar)|ponha|cri(?:e|a|ar)|salv(?:e|a|ar)|inclu(?:a|i|ir))', AG = '(?: (?:n[ao]|em|pr[ao]|para [ao]) (?:minha |meu |nossa )?(?:agenda|calendario))';
    while (take(B + ',? ?(?:e |ai |entao )*(?:por favor,? )?(?:eu )?(?:(?:quero|queria|gostaria|preciso|pode|poderia|da pra)(?: que)?(?: voce)?(?: me)? )?' + VERB + ' (?:pra mim )?(?:(?:ess[ea]|est[ea]|a|o|uma?) )?(?:atividade|compromisso|evento|tarefa|item|isso|lembrete)' + AG + '?(?: (?:de|para|pra))?' + Z) || take(B + ',? ?(?:e |ai )?(?:(?:quero|queria|gostaria|preciso|pode)(?: que)?(?: voce)? )?(?:' + VERB + ')' + AG + Z) || take(B + '(?:n[ao]|em) (?:minha |meu )(?:agenda|calendario)' + Z));
    take('^[\\s\\u0001,.]*(?:por favor,? )?(?:que )?(?:eu )?(?:tenho|vou ter|terei|marquei|agendei|to com|estou com|vai ter)(?: que(?: ir)?)?(?: (?:uma?|n[oa]|o|a))?(?= )');
    let wdSaid = null; if ((m = take(B + '(?:n[ao] |ness[ae] |nest[ae] |est[ae] |proxim[ao] )*' + WDR + ',? (?=dia (?:\\d|' + NW + ')|\\d{1,2}\\/\\d|\\d{1,2} de )'))) wdSaid = WD[m[1]];

    if (take(B + '(?:para |pra )?(?:compartilhad[oa]|compartilhar|em conjunto|calendario conjunto)' + Z)) r.shared = true;
    if ((m = take(B + '(?:com |em |de )?jejum (?:de )?(\\d{1,2}) ?(?:h|horas?)\\b'))) r.fast = +m[1];
    // avisos: "me avisa 1 dia e 1 hora antes"
    const Q = N1 + ' ?(minutos?|min|horas?|h|dias?|semanas?)', uni = (n, u) => num(n) * (/^m/.test(u) ? 1 : /^h/.test(u) ? 60 : /^d/.test(u) ? 1440 : 10080);
    while ((m = take(B + '(?:(?:,|e|que|quero|gostaria|voce|tambem) )*(?:me )?(?:lembr(?:ar|a|e|ete)|avis(?:ar|a|e|o)|alarme)(?:-me)?(?: tambem)?(?: com)? ' + Q + '(?:,? (?:e )?' + Q + ')? (?:antes|de antecedencia)(?: d[aeo]s?)?' + Z))) { r.rem = [...(r.rem || []), uni(m[1], m[2]), ...(m[3] ? [uni(m[3], m[4])] : [])]; }

    // duração: "por 7 dias", "de 1h", "com 2 horas de duração"
    let lasts = 0, runs = 0; if ((m = take(B + '(?:por|durante) ' + N1 + ' (dias|semanas)' + Z))) runs = num(m[1]) * (m[2][0] === 's' ? 7 : 1);
    const HM = N1 + ' ?(h|horas?|min|minutos?)', two4 = x => /\d ?h|\d:\d|\bas \S/.test(low.slice(0, x.index) + low.slice(x.index + x[0].length)) && !/^ (?:as|a|ate) /.test(low.slice(x.index + x[0].length));
    if ((m = take(B + '(?:com |de |por )?' + HM + ' de duracao' + Z) || take(B + '(?:de|com) ' + HM + Z, two4))) lasts = num(m[1]) * (m[2][0] === 'h' ? 60 : 1);

    // repetição
    const ORD = { primeir: 1, segund: 2, terceir: 3, quart: 4 }, day = x => WD[x.replace(/[- ]feiras?$/, '')] ?? WD[x.replace(/[- ]feiras?$/, '').replace(/s$/, '')];
    const two = take(B + '(?:quinzenal(?:mente)?|a cada (?:quinze|15) dias)' + Z) ? 2 : 1;
    if ((m = take(B + '(todo |cada )?(?:no )?ultimo dia (do|de cada|de todo) mes' + Z))) { if (m[1] || m[2] !== 'do') r.rep = { f: 'm', day: 31 }; r.date = iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)); }
    else if ((m = take(B + '(?:toda |na )?(primeir|segund|terceir|quart)[ao] ' + WDR + ' (?:do|de cada|de todo) mes'))) r.rep = { f: 'nth', nth: ORD[m[1]], wd: WD[m[2]] };
    else if ((m = take(B + '(?:de |toda )?' + WDR + ' (?:a|ate) ' + WDR + Z))) { const a = WD[m[1]], b = WD[m[2]], days = []; for (let i = a; ; i = (i + 1) % 7) { days.push(i); if (i === b) break; } r.rep = { f: 'w', days: days.sort() }; }
    else if (take(B + '(?:em |nos )?(?:todos os )?dias uteis' + Z)) r.rep = { f: 'w', days: [1, 2, 3, 4, 5] };
    else if (take(B + 'dia sim,?(?: e)? dia nao' + Z)) r.rep = { f: 'd', n: 2 };
    else if ((m = take(B + '(?:todo dia ' + N1 + '|dia ' + N1 + ' (?:de|do) (?:cada|todo) mes)' + Z, x => !/^ ?(?:h|:)/.test(low.slice(x.index + x[0].length))))) { const n = num(m[1] || m[2]); r.rep = { f: 'm', day: n }; r.date = nextDom(n); }
    else if (take(B + '(?:todo(?:s os)? dias?|diariamente|cada dia)' + Z)) r.rep = { f: 'd' };
    else if (take(B + 'todos? (?:o |os )?(?:fim|fins|final|finais) de semana' + Z)) r.rep = { f: 'w', days: [0, 6] };
    else if ((m = take(B + '(tod[ao]s?(?: [ao]s)?|[ao]s|aos|nas|nos)? ?(' + WDL + '(?:(?:, ?(?:e )?| e | )' + WDL + ')*)' + Z, x => /^tod/.test(x[1] || '') || two > 1 || (x[2].match(new RegExp(WDL, 'g')) || []).length > 1 || (/s$/.test(x[1] || '') && /s\b/.test(x[2])) || /^(domingos|segundas|tercas|quartas|quintas|sextas|sabados)/.test(x[2])))) r.rep = { f: 'w', days: [...new Set(m[2].match(new RegExp(WDL, 'g')).map(day))].sort() };
    else if ((m = take(B + 'a cada ' + N1 + ' (dias|semanas|meses)' + Z))) r.rep = { f: { dias: 'd', semanas: 'w', meses: 'm' }[m[2]], n: num(m[1]) };
    else if (take(B + '(?:toda semana|semanalmente|semanal)' + Z) || two > 1) r.rep = { f: 'w' };
    else if (take(B + '(?:todo mes|mensalmente|mensal)' + Z)) r.rep = { f: 'm' };
    else if (take(B + '(?:todo ano|anualmente|anual)' + Z)) r.rep = { f: 'y' };
    if (r.rep && two > 1 && r.rep.f === 'w') r.rep.n = 2;
    let every = null; if ((m = take(B + 'de ' + N1 + ' em ' + N1 + ' horas' + Z, x => num(x[1]) === num(x[2]) && num(x[1]) > 0 && num(x[1]) < 24))) every = num(m[1]);

    // tempo relativo: "daqui a 2 horas", "em meia hora"
    if ((m = take(B + '(?:daqui a|daqui|em|dentro de) (?:(meia) hora|' + N1 + ' ?(minutos?|min|horas?|h)(?: e (meia))?)' + Z))) { const d = new Date(+now + (m[1] ? 30 : num(m[2]) * (/^h/.test(m[3]) ? 60 : 1) + (m[4] ? 30 : 0)) * 6e4); r.date = iso(d); r.time = pad(d.getHours()) + ':' + pad(d.getMinutes()); }

    // períodos: "de 4 a 15 de janeiro", "de 26/12 a 04/01", "dia 26 até dia 2"
    const DM = '(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?', per = (a, b) => { if (a && b && b >= a) { r.date = a; r.rep = { ...(r.rep || { f: 'd' }), until: b }; } else bad(); };
    if (!r.date) {
      if ((m = take(B + '(?:de |do dia |entre )?' + DM + ' (?:a|ate|e)(?: o)?(?: dia)? ' + DM + Z))) { const a = near(+m[1], +m[2], yr(m[3])); let b = mk(yr(m[6]) || +(a || today).slice(0, 4), +m[5], +m[4]); if (a && b && b < a && !m[6]) b = mk(+a.slice(0, 4) + 1, +m[5], +m[4]); per(a, b); }
      else if ((m = take(B + '(?:de |do dia |dia |entre )?' + N1 + '(?: de ' + MOR + ')? (?:a|ate|e)(?: o)?(?: dia)? ' + N1 + ' de ' + MOR + '(?: de (\\d{4}))?' + Z, street))) { const a = near(num(m[1]), MO[m[2] || m[4]], yr(m[5])); let b = a && mk(+a.slice(0, 4), MO[m[4]], num(m[3])); if (a && b && b < a) b = mk(+a.slice(0, 4) + 1, MO[m[4]], num(m[3])); per(a, b); }
      else if ((m = take(B + '(?:do |de )?dia (\\d{1,2}) (?:a|ate)(?: o)? dia (\\d{1,2})' + Z))) { const a = nextDom(+m[1]); per(a, a && nextDom(+m[2], a)); }
    }
    let until = null;
    if (r.rep && !r.rep.until) { if ((m = take(B + 'ate (?:o )?(?:dia )?' + DM + Z))) until = near(+m[1], +m[2], yr(m[3])); else if ((m = take(B + 'ate (?:o )?(?:dia )?' + N1 + ' de ' + MOR + '(?: de (\\d{4}))?' + Z))) until = near(num(m[1]), MO[m[2]], yr(m[3])); if (until) r.rep.until = until; }

    // data
    const from = take(B + 'a partir d[eoa]' + Z) ? 1 : 0;
    if (!r.date) {
      if ((m = take(B + '(?:no dia |dia |em |ate )?(\\d{1,2})[\\/.](\\d{1,2})(?:[\\/.](\\d{4}|\\d{2}))?' + Z))) { const d = near(+m[1], +m[2], yr(m[3])); d ? r.date = d : bad(); }
      else if ((m = take(B + '(?:no dia |dia |em |ate )?' + N1 + '[o\\u00ba]? de ' + MOR + '(?: de (\\d{4}))?' + Z, street))) { const d = near(num(m[1]), MO[m[2]], yr(m[3])); d ? r.date = d : bad(); }
      else if ((m = take(B + '(?:no |ate o |ate )?dia ' + N1 + Z))) { r.date = nextDom(num(m[1])); if (!r.date) bad(); }
      else if (take(B + 'depois de amanha' + Z)) r.date = add(today, 2);
      else if (take(B + 'amanha cedo' + Z)) { r.date = add(today, 1); r.notes.push('Escolha a hora: você escreveu "cedo".'); }
      else if (take('(?:^|(?<!\\bd[aeo])[\\s\\u0001])(?:para |pra )?amanha' + Z)) r.date = add(today, 1);
      else if (take(B + '(?:para |pra )?hoje' + Z)) r.date = today;
      else if ((m = take(B + '(?:daqui a|daqui|em|dentro de) (\\d{1,3}|' + NW + ') (dias?|semanas?|mes|meses)' + Z))) { const n = num(m[1]); if (/^me/.test(m[2])) { const x = new Date(now.getFullYear(), now.getMonth() + n, 1), l = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(now.getDate(), l)); r.date = iso(x); } else r.date = add(today, /^s/.test(m[2]) ? n * 7 : n); }
      else if (!r.rep && (m = take(B + '(?:n[ao] |ness[ae] |nest[ae] |est[ae] |ate |para |pra )?(proxim[ao] )?' + WDR + '( que vem| da semana que vem| agora)?' + Z))) {
        const n = (WD[m[2]] - now.getDay() + 7) % 7 || 7; r.date = add(today, n);
        if (m[3] === ' da semana que vem') r.date = add(add(today, 7 - now.getDay()), WD[m[2]]);
        else if (m[1] || m[3] === ' que vem') { r.alt = add(today, n + 7); r.notes.push('"Que vem" pode ser ' + fmt(r.date) + ' ou ' + fmt(r.alt) + '. Confira a data.'); }
      }
      else if (!r.rep && take(B + '(?:n[eo]sse |neste |no |este )?(?:fim|final) de semana' + Z)) { r.date = add(today, (6 - now.getDay() + 7) % 7); r.notes.push('Coloquei no sábado. Mude se for domingo.'); }
      else if (take(B + '(?:na )?semana que vem' + Z)) r.date = add(today, 8 - now.getDay());
    }

    if (wdSaid !== null && r.date && !r.rep && dow(r.date) !== wdSaid) r.notes.push(cap(fmt(r.date)) + ' não cai em ' + DN[wdSaid] + '. Confira a data.');

    // hora
    if (r.time === null) {
      const PER = '(?: d[ae] (manha|tarde|noite|madrugada))?', MI = '(?: e (meia|quinze|trinta|quarenta e cinco|quarenta|vinte|dez|cinquenta|cinco|\\d{2}))?';
      const U = '(?: ?(?:h|hs|hrs|horas?)(?: ?(\\d{2}) ?(?:min(?:utos)?)?)?|:(\\d{2}) ?h?)', HX = N1 + '(?:' + U + ')?' + MI + PER; // 5 grupos: hora, min, min, min falado, período
      const mk2 = (g, p) => { let h = num(g[0]), mi = g[1] || g[2] ? +(g[1] || g[2]) : g[3] ? num(g[3]) : 0; p = g[4] || p; if (h === undefined || h > 24 || mi > 59) return null; if (h === 24) h = 0; if ((p === 'tarde' || p === 'noite') && h < 12) h += 12; else if (p === 'noite' && h === 12) h = 0; return { t: pad(h) + ':' + pad(mi), h, p, loose: !p && !(g[1] || g[2]) && h > 0 && h < 6 && !/^\d+$/.test(g[0]) }; };
      const strong = g => g[1] || g[2] || g[4] || g[5];
      const G = i => [m[i], m[i + 1], m[i + 2], m[i + 3], m[i + 4]];
      const tok = x => /h|:/.test(x);
      if ((m = take(B + '(\\d{1,2}|dez|quinze|vinte|cinco) (?:minutos )?(?:pr[ao]s|para as) ' + N1 + PER + Z))) { const a = mk2([m[2], null, null, null, m[3]]); if (a) { let t = mins(a.t); if (!a.p && a.h < 7) t += 720; r.time = hhmm(t - num(m[1])); } }
      else if ((m = take(B + '(?:as |a )?(\\d{1,2}(?:h(?:\\d{2})?|:\\d{2}|(?: ?horas?))?(?:(?:, ?(?:e )?| e )(?:as )?\\d{1,2}(?:h(?:\\d{2})?|:\\d{2}|(?: ?horas?))?)+)' + Z, x => /(?:h(?:\d{2})?|:\d{2}|horas?)$/.test(x[1]) && (/^[\s\u0001]*as? /.test(x[0]) || /^\d{1,2}(?:h|:| ?horas?)/.test(x[1])) && x[1].match(/\d{1,2}(?:(?:h|:)\d{2})?/g).every(q => +q.split(/h|:/)[0] < 24) && !/\bentre$/.test(low.slice(0, x.index))))) { const l = [...new Set(m[1].replace(/ ?horas?/g, 'h').match(/\d{1,2}(?:(?:h|:)\d{2})?/g).map(q => { const [a, b] = q.split(/h|:/); return pad(+a) + ':' + pad(Math.min(59, +(b || 0))); }))]; r.time = l[0]; r.more = l.slice(1); }
      else if ((m = take(B + '(?:(das|de|entre) (?:as )?)?' + HX + ' ?(-|ate as|ate a|ate|as|a|e as|e) ?' + HX + Z, x => (x[7][0] !== 'e' || x[1] === 'entre') && ( tok(x[0].replace(/^\D+$/, '')) && /\d ?h|\d:\d|horas?/.test(x[0]) || x[1] === 'das' || !!x[6] || !!x[12])))) { const b = mk2(G(8)), a = mk2(G(2), b && b.p === 'tarde' && num(m[2]) < 12 && num(m[2]) < num(m[8]) ? 'tarde' : null); if (a && b) { r.time = a.t; r.end = b.t; } }
      else {
        const one = (pre, ok) => { m = take(B + pre + HX + Z, ok); if (!m) return false; const a = mk2(G(1)); if (!a) { r.notes.push('Não entendi a hora. Confira.'); return true; } r.time = a.t; r._h = { h: a.h, p: a.p, vague: !a.p && !/\d ?h|:|horas?/.test(m[0]) }; return true; };
        one('(?:as |pelas |ate as )') || one('a ', x => /\ba (uma|\d+ ?h|\d+:)/.test(x[0])) || one('', x => !!(x[5] || /\d ?h(?![a-z])|\d:\d|\d ?(?:hs|hrs|horas?)|horas?\b/.test(x[0]) || (x[4] === 'meia'))) ||
          (take(B + '(?:ao |no )?meio[- ]dia e meia' + Z) && (r.time = '12:30')) || (take(B + '(?:ao |no )?meio[- ]dia' + Z) && (r.time = '12:00')) ||
          (take(B + '(?:a |as )?meia[- ]noite' + Z) && (r.time = '00:00', r.notes.push('Meia-noite é o começo do dia escolhido. Confira a data.')));
        if (!r.time && (m = take('(?:^|(?<!\\bcafe)[\\s\\u0001])(?:de |pela |a |à )(manha|tarde|noite)' + Z))) r.notes.push('Escolha a hora: você escreveu "' + { manha: 'manhã', tarde: 'tarde', noite: 'noite' }[m[1]] + '".');
        const v = r._h; if (v && !v.p && v.h > 0 && v.h < 12 && !r.rep) { const pm = hhmm(mins(r.time) + 720); if ((v.vague && v.h < 6) || (r.date === today && at(today, r.time) <= now && at(today, pm) > now)) { r.notes.push('Entendi ' + pm + '. Mude se for de manhã.'); r.time = pm; } }
      }
      if (r.time && !r.end && (m = take(B + '(?:por|durante) ' + N1 + ' ?(h|horas?|min|minutos?)' + Z))) r.end = hhmm(mins(r.time) + num(m[1]) * (m[2][0] === 'h' ? 60 : 1));
    }
    delete r._h; if (lasts && r.time && !r.end && !r.more) r.end = hhmm(mins(r.time) + lasts);
    if (every) { if (!r.time) r.notes.push('Escreva a primeira hora. Exemplo: às 6h, de ' + every + ' em ' + every + ' horas.'); else { r.more = []; for (let t = mins(r.time) + every * 60; t < mins(r.time) + 1440; t += every * 60) r.more.push(hhmm(t)); if (!r.rep) r.rep = { f: 'd' }; } }
    if (r.more && r.more.length) r.notes.push('Serão ' + (r.more.length + 1) + ' itens: ' + [r.time, ...r.more].join(', ') + '.'); else r.more = null;

    if (runs) { if (!r.date) r.date = r.time && at(today, r.time) <= now ? add(today, 1) : today; r.rep = { ...(r.rep || { f: 'd' }), until: add(r.date, runs - 1) }; }

    // primeira data de uma repetição, ou hora sem data
    if (r.rep && r.rep.f === 'w' && !r.rep.days) r.rep.days = [r.date ? dow(r.date) : now.getDay()];
    if (r.rep && r.rep.f === 'm' && !r.rep.day && r.date) r.rep.day = +r.date.slice(8);
    if (r.rep) { let s = r.date || today; const probe = { date: s, rep: r.rep }; for (let i = 0; i < 370; i++, s = add(s, 1)) if (falls(probe, s) && !(s === today && r.time && at(s, r.time) <= now)) break; r.date = s; }
    else if (!r.date && r.time) { r.date = at(today, r.time) <= now ? add(today, 1) : today; r.auto = true; }

    // título: o que sobrou do texto original
    cut.sort((a, b) => a[0] - b[0]); let t = '', p = 0; for (const [a, b] of cut) { if (a >= p) t += src.slice(p, a) + ' '; p = Math.max(p, b); } t += src.slice(p);
    t = t.replace(/\s+/g, ' ').replace(/ ([,.;!?])/g, '$1').replace(/([,.;])(?:\s*(?:e\b)?\s*[,.;])+/g, '$1').trim();
    r.kind = EXAM.test(whole) ? 'exame' : (r.time && r.end) || APPT.test(whole) ? 'compromisso' : 'tarefa';
    if (r.rem) r.rem = [...new Set(r.rem)].sort((a, b) => a - b); if (r.kind !== 'tarefa' && !r.place) { const pl = /\s(?:n[oa]s?|em) ((?:lab|laboratorio|clinica|hospital|consultorio|shopping|restaurante|posto|unidade|rua|av|avenida|escritorio|predio|faculdade|maua|bar|casa)\b.*)$/.exec(flat(t)); if (pl) { r.place = t.slice(pl.index + pl[0].length - pl[1].length).trim(); t = t.slice(0, pl.index); } }
    const trim = s => s.replace(/^[\s,;:.!–-]+/, '').replace(/[\s,;:.!–-]+$/, '');
    t = trim(t).replace(/^me acord[ae]r?\b/i, 'acordar').replace(/^(?:por favor,? )?(?:me |não me deixe esquecer de |preciso |tenho que |tenho )?(?:lembr[ae]r?(?:-me)?(?: d[eoa])?|marca?r?|agendar?|anotar?|adicionar?|avis[ae]r?(?: d[eoa])?)\s+/i, '').replace(/^(?:tenho que|preciso|tenho)\s+/i, '');
    for (let i = 0; i < 3; i++) t = trim(t).replace(/(?:^|[\s,]+)(?:no|na|em|de|do|da|às|as|para|pra|dia|e|a|o|até|ate|das|agora|eu|que|você|voce|quero)$/i, '');
    t = trim(t); r.title = t ? t[0].toUpperCase() + t.slice(1) : '';
    if (r.kind === 'exame') r.shared = false;
    if (r.date && holiday(r.date) && !r.rep) r.notes.push(cap(fmt(r.date)) + ' é feriado: ' + holiday(r.date) + '.');
    return r;
  }
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const DN = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function fmt(s) { const d = at(s); return DS[d.getDay()] + ', ' + d.getDate() + '/' + pad(d.getMonth() + 1); }
  function repText(r) {
    if (!r) return 'Não repete';
    const n = r.n || 1, u = r.until ? ', até ' + r.until.split('-').reverse().join('/') : '';
    if (r.f === 'd') return (n > 1 ? 'A cada ' + n + ' dias' : 'Todo dia') + u;
    if (r.f === 'w') { const d = r.days || []; const s = d.join(''); const x = s === '12345' ? 'Segunda a sexta' : s === '0123456' ? 'Todo dia' : s === '06' ? 'Fim de semana' : 'Toda semana: ' + d.map(i => DS[i]).join(', '); return (n > 1 ? 'A cada ' + n + ' semanas: ' + d.map(i => DS[i]).join(', ') : x) + u; }
    if (r.f === 'm') return (r.day === 31 && n === 1 ? 'Todo último dia do mês' : n > 1 ? 'A cada ' + n + ' meses' : 'Todo mês') + u;
    if (r.f === 'y') return 'Todo ano' + u;
    return r.nth + 'ª ' + DN[r.wd] + ' do mês' + u;
  }

  /* ---------- lembretes ---------- */
  const defRem = k => k === 'exame' ? [120] : k === 'compromisso' ? [30] : [0];
  const human = n => n === 0 ? 'na hora' : n < 60 ? n + ' min antes' : n < 1440 ? (n % 60 ? Math.floor(n / 60) + ' h ' + n % 60 + ' min' : n / 60 + ' h') + ' antes' : n < 10080 ? n / 1440 + (n === 1440 ? ' dia' : ' dias') + ' antes' : n / 10080 + (n === 10080 ? ' semana' : ' semanas') + ' antes';
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 1) || 1; }
  // kind do aviso: 'item' (pode concluir), 'aviso' (véspera, jejum, exame) ou 'dia'. snz: avisos adiados pela pessoa.
  function alarms(items, days, cfg, now, max, horizon, snz) {
    const t0 = iso(now), to = add(t0, horizon || 30), out = []; max = max || 60;
    const put = (when, title, body, o, tag, type) => { if (when > now) out.push({ id: hash(o ? o.id + o.key + tag : tag + iso(when)), when, title: o && o.it.top ? 'Importante: ' + title : title, body, item: o ? o.id : null, key: o ? o.key : null, type, low: !o || !!o.it.routine }); };
    const wake = !cfg || cfg.wakeOn !== false ? cfg && cfg.wake || '06:30' : null;
    for (const o of list(items, days, t0, add(to, 8))) {
      if (o.done) continue; const ty = o.it.kind === 'exame' ? 'aviso' : 'item', st = o.time && at(o.date, o.time), chg = Math.max(o.it.made || 0, o.it.mod || 0);
      if (o.time) {
        const rem = o.it.rem || defRem(o.it.kind);
        for (const n of rem) { if (!n && o.it.routine && o.time === wake) continue; put(new Date(st - n * 6e4), o.it.title, (n ? human(n).replace(' antes', '') + ' para começar, às ' : 'Agora, ') + o.time + (o.it.place ? ', ' + o.it.place : ''), o, 'r' + n, ty); }
        // marcado em cima da hora: todos os avisos já tinham passado quando o item foi criado
        if (rem.length && !rem.includes(0) && rem.every(n => st - n * 6e4 <= chg)) put(st, o.it.title, 'Agora, ' + o.time + (o.it.place ? ', ' + o.it.place : ''), o, 'r0', ty);
      }
      if (o.it.kind === 'exame') {
        const docs = (o.it.docs || []).filter(d => !d.ok).map(d => d.t), v = [o.it.prep, docs.length ? 'Separar: ' + docs.join(', ') : ''].filter(Boolean).join('. ');
        put(at(add(o.date, -1), '18:00'), 'Amanhã: ' + o.it.title, (o.time ? 'Às ' + o.time + '. ' : '') + v, o, 'vespera', 'aviso');
        if (o.time && o.it.fast) put(new Date(st - o.it.fast * 36e5), 'Começa o jejum de ' + o.it.fast + ' h', 'Para ' + o.it.title + ', às ' + o.time, o, 'jejum', 'aviso');
      }
    }
    if (wake) for (let s = t0; s <= to; s = add(s, 1)) {
      const l = list(items, days, s, s).filter(o => !o.done); if (!l.length) continue; const f = l.find(o => o.time && o.time > wake) || l.find(o => o.time);
      put(at(s, wake), 'Bom dia. ' + (l.length === 1 ? '1 item hoje' : l.length + ' itens hoje'), f ? 'Primeiro horário: ' + f.time + ', ' + f.it.title : l.slice(0, 3).map(o => o.it.title).join(', '), null, 'dia', 'dia');
    }
    for (const z of snz || []) { const w = new Date(z.when), i = z.item && items.find(x => x.id === z.item); if (w > now && (!z.item || (i && !(i.done && i.done[z.key || 'x']) && (!z.day || occ(i, z.day, z.day).some(o => o.key === z.key))))) out.push({ ...z, when: w, low: false }); }
    out.sort((a, b) => a.when - b.when);
    if (out.length <= max) return out;
    // não cabe tudo: exames, compromissos e tarefas avulsas primeiro; a rotina ocupa o resto
    const hi = out.filter(a => !a.low).slice(0, max - Math.min(20, Math.floor(max / 3))), keep = new Set(hi); for (const a of out) { if (keep.size >= max) break; keep.add(a); }
    const res = out.filter(a => keep.has(a)); res.cut = out.find(a => !keep.has(a)).when; return res;
  }
  function ics(items, days, cfg, now, snz) {
    const e = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const u = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const fold = l => { const b = []; let c = ''; let n = 0; for (const ch of l) { const k = new TextEncoder().encode(ch).length; if (n + k > 73) { b.push(c); c = ' '; n = 1; } c += ch; n += k; } b.push(c); return b.join('\r\n'); };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda pessoal//PT', 'CALSCALE:GREGORIAN'];
    for (const a of alarms(items, days, cfg, now, 900, 30, snz)) L.push('BEGIN:VEVENT', 'UID:' + a.id + '@agenda-pessoal', 'DTSTAMP:' + u(now), 'DTSTART:' + u(a.when), 'DTEND:' + u(new Date(+a.when + 5 * 6e4)), 'SUMMARY:' + e(a.title), 'DESCRIPTION:' + e(a.body), 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', 'DESCRIPTION:' + e(a.title), 'END:VALARM', 'END:VEVENT');
    L.push('END:VCALENDAR'); return L.map(fold).join('\r\n') + '\r\n';
  }
  return { iso, cap, at, add, dow, diff, mins, hhmm, pad, noAcc, holiday, falls, occ, list, conflicts, span, parse, fmt, repText, defRem, human, alarms, ics, DN, DS, MN };
})();
if (typeof module !== 'undefined') module.exports = Core;
