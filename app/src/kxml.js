/* 工程計画作成支援システム（国土交通省）の工程計画情報XMLの読み取り。
   宣言は encoding="Shift_JIS" だが中身は UTF-8 で書かれているので、まず UTF-8 として読み、文字化けがあれば Shift_JIS で読み直す。
   ここではアプリに依存しない素のデータ（鏡・休日・体系の木）にするだけで、工程表への変換は本体で行う。 */
const KXML = (() => {
  const decode = buf => {
    const u8 = new Uint8Array(buf);
    let s = new TextDecoder('utf-8').decode(u8);
    if (s.includes('�')) { try { s = new TextDecoder('shift_jis').decode(u8) } catch (_) { } }
    return s;
  };
  const kids = (e, tag) => [...e.children].filter(c => c.tagName === tag);
  const kid = (e, tag) => e ? [...e.children].find(c => c.tagName === tag) || null : null;
  const txt = (e, tag) => { const k = kid(e, tag); return k ? (k.textContent || '').trim() : null };
  const num = v => { if (v == null || v === '') return null; const n = Number(v); return isFinite(n) ? n : null };
  const ymd = v => { const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(v || '').trim()); return m ? `${m[1]}-${m[2]}-${m[3]}` : '' };
  const att = (e, tag, a) => { const k = kid(e, tag); return k ? k.getAttribute(a) : null };
  const conn = v => { const m = /^(\d+)\s*,\s*(\d+)$/.exec(String(v || '').trim()); return m ? { no: +m[1], per: +m[2] } : null };

  function period(p) {
    return {
      n: +p.getAttribute('番号'),
      start: num(txt(p, '開始')), startV: att(p, '開始', 'V'),
      days: num(txt(p, '日数')), daysV: att(p, '日数', 'V'),
      parties: num(txt(p, '班数')), partiesV: att(p, '班数', 'V'),
      end: num(txt(p, '終了')),
      pt: num(txt(p, '接続点')), offset: num(txt(p, '接続日')),
      conn: conn(txt(p, '接続')), child: conn(txt(p, '接続子')),
      other: num(txt(p, '他')), rainN: att(p, '雨休', 'N'),
      add: txt(p, '加算'), kuri: txt(p, 'クリ'), hosei: txt(p, '日補'),
    };
  }
  function hist(h) {
    if (!h) return null;
    const ps = kids(h, '期間').map(period).filter(p => p.start != null || p.days != null || p.conn);
    return {
      daily: num(txt(h, '日当り作業量')), dailyV: att(h, '日当り作業量', 'V'),
      std: num(txt(h, '標準作業日数')), rainRate: num(txt(h, '雨休率')),
      rainDays: num(att(h, '雨休', '雨休率')), holiday: num(txt(h, '休日')),
      remain: num(txt(h, '設定残日数')), amount: num(txt(h, '金額')), tekiyo: txt(h, '摘要') || '',
      periods: ps,
    };
  }
  function node(e) {
    const J = kids(e, 'J条件').map(j => [txt(j, '設問') || '', txt(j, '回答') || '']);
    const cond = txt(e, '施工条件');
    return {
      name: txt(e, '名称') || '', unit: txt(e, '単位') || '', level: num(txt(e, 'レベル')), qty: num(txt(e, '数量')),
      no: num(txt(e, '番号')), spec: txt(e, '規格') || '', kubun: txt(e, '区分'), site: e.getAttribute('施工個所'),
      code: txt(e, 'コード') || '', eda: txt(e, '枝番') || '', cond: cond || '',
      conds: cond ? cond.split(/;\s*/).filter(Boolean).map(s => { const i = s.indexOf('='); return i < 0 ? [s.trim(), ''] : [s.slice(0, i).trim(), s.slice(i + 1).trim()] }) : [],
      J, dailyB: num(txt(e, '日当り施工量')), sekoDays: txt(e, '施工日数'), unitQty: num(txt(e, '単位数量')), tekiyoYM: txt(e, '歩掛適用年月') || '',
      hist: hist(kid(e, '工程履歴')),
      children: kids(e, '体系').map(node),
    };
  }
  function parse(buf) {
    const text = typeof buf === 'string' ? buf : decode(buf);
    const doc = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('XMLとして読み取れませんでした');
    const root = doc.documentElement;
    const kg = kid(root, '鏡ブロック'), tk = kid(root, '体系ブロック');
    if (!kg || !tk) throw new Error('工程計画作成支援システムのXML（鏡ブロック・体系ブロック）ではありません');
    const sb = kid(kg, '整備局'), tg = kid(kg, '対象工事区分'), kh = kid(kg, '工程履歴');
    const kagami = {
      file: txt(kg, 'ファイル名') || '', format: att(kg, 'ファイル名', '形式') || '',
      name: txt(kg, '工事名') || '', jigyo: txt(kg, '事業区分') || '', place: txt(kg, '工事地名') || '', kubun: txt(kg, '工事区分') || '',
      from: ymd(txt(kg, '工期自')), to: ymd(txt(kg, '工期至')), days: num(txt(kg, '日数')), rainRate: num(txt(kg, '雨休率')),
      direct: num(txt(kg, '直接工事費')), start: ymd(txt(kg, '開始日')),
      kyokuCode: txt(sb, 'コード') || '', kyokuName: txt(sb, '名称') || '',
      taishoName: txt(tg, '名称') || '', A: num(txt(tg, 'A')), b: num(txt(tg, 'b')), prep: num(txt(tg, '準備')), clean: num(txt(tg, '後片付')),
      histFrom: ymd(txt(kh, '開始日')), histTo: ymd(txt(kh, '終了日')), note: txt(kh, '備考') || '', perCount: num(txt(kh, '期間数')),
    };
    const holidays = kids(kid(root, '休日ブロック') || root, '休日').map(h => {
      const a = (h.textContent || '').split(',').map(s => s.trim());
      return { name: a[0] || '作業不能期間', m1: +a[1], d1: +a[2], y0: +a[3], y1: +a[4], m2: +a[5], d2: +a[6], flag: a[7] };
    }).filter(h => h.m1 && h.d1 && h.m2 && h.d2);
    return { kagami, holidays, nodes: kids(tk, '体系').map(node) };
  }
  /* 書き出し：要素の木 [tag, attrs, children|text] を、受領XMLと同じ書式（2スペース字下げ・CRLF・空要素は <a></a>）の文字列にする */
  const xe = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const xa = s => xe(s).replace(/"/g, '&quot;');
  function write(rootEl) {
    const out = ['<?xml version="1.0" encoding="Shift_JIS"?>'];
    const w = (el, d) => {
      if (el == null) return;
      const [tag, at, body] = el, pad = '  '.repeat(d);
      const a = at ? Object.entries(at).map(([k, v]) => ` ${k}="${xa(v)}"`).join('') : '';
      if (Array.isArray(body)) { out.push(`${pad}<${tag}${a}>`); for (const c of body) w(c, d + 1); out.push(`${pad}</${tag}>`) }
      else out.push(`${pad}<${tag}${a}>${xe(body)}</${tag}>`);
    };
    w(rootEl, 0);
    return out.join('\r\n') + '\r\n';
  }
  /* 文字列 → Shift_JIS（Windows-31J）のバイト列。表はブラウザの Shift_JIS デコーダから作る。
     Shift_JIS に無い文字は「？」にして、その文字を bad に集める */
  let SJ = null;
  const ALIAS = { '\u301C': '\uFF5E', '\u2212': '\uFF0D', '\u2016': '\u2225', '\u00A2': '\uFFE0', '\u00A3': '\uFFE1', '\u00AC': '\uFFE2', '\u2014': '\u2015' };
  function sjisMap() {
    if (SJ) return SJ;
    SJ = new Map(); const dec = new TextDecoder('shift_jis');
    for (let b = 0xA1; b <= 0xDF; b++) SJ.set(dec.decode(new Uint8Array([b])), [b]);
    for (let h = 0x81; h <= 0xFC; h++) { if (h > 0x9F && h < 0xE0) continue;
      for (let l = 0x40; l <= 0xFC; l++) { if (l === 0x7F) continue; const c = dec.decode(new Uint8Array([h, l]));
        if (c.length === 1 && c !== '�' && !SJ.has(c)) SJ.set(c, [h, l]) } }
    return SJ;
  }
  function encodeSjis(str) {
    const m = sjisMap(), out = [], bad = new Set();
    for (const c of str) { const u = c.codePointAt(0);
      if (u < 0x80) { out.push(u); continue }
      const v = m.get(c) || m.get(ALIAS[c] || '') || m.get(c.normalize('NFKC').length === 1 ? c.normalize('NFKC') : '');
      if (v) out.push(...v); else { bad.add(c); out.push(0x81, 0x48) } }
    return { bytes: new Uint8Array(out), bad: [...bad] };
  }
  return { parse, decode, write, encodeSjis };
})();
