/* 使用說明頁的中英文切換：只換文字，不動網站本身的語言機制 */
(function () {
  var btn = document.getElementById('hLang');
  var dataEl = document.getElementById('hEnData');
  if (!btn || !dataEl) return;
  var en;
  try { en = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var zh = null;
  var UI = {
    zh: { back: null, start: '新手教學', features: '功能介紹', faq: '常見問題', end: '回到首頁開始使用', btn: 'English' },
    en: { back: '← Back to home', start: 'Getting started', features: 'Features', faq: 'Common questions', end: 'Back to home', btn: '中文' }
  };
  function snap() {
    return {
      h1: document.querySelector('.h-main h1').textContent,
      intro: document.querySelector('.h-intro').textContent,
      start: [].map.call(document.querySelectorAll('.h-steps li'), function (n) { return n.textContent; }),
      features: [].map.call(document.querySelectorAll('.h-features li'), function (n) { return [n.querySelector('strong').textContent, n.childNodes[n.childNodes.length - 1].textContent]; }),
      faq: [].map.call(document.querySelectorAll('#faq details'), function (n) { return [n.querySelector('summary').textContent, n.querySelector('p').textContent]; }),
      back: document.querySelector('.h-back').textContent
    };
  }
  function apply(lang) {
    if (!zh) zh = snap();
    var d = lang === 'en' ? en : zh;
    var u = UI[lang];
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
    document.querySelector('.h-main h1').textContent = d.help_title || d.h1;
    document.querySelector('.h-intro').textContent = d.intro;
    var nav = document.querySelectorAll('.h-nav a');
    nav[0].textContent = u.start; nav[1].textContent = u.features; nav[2].textContent = u.faq;
    var hs = document.querySelectorAll('.h-main h2');
    hs[0].textContent = u.start; hs[1].textContent = u.features; hs[2].textContent = u.faq;
    var ol = document.querySelector('.h-steps'); ol.innerHTML = '';
    (d.start || []).forEach(function (s) { var li = document.createElement('li'); li.textContent = s; ol.appendChild(li); });
    var ul = document.querySelector('.h-features'); ul.innerHTML = '';
    (d.features || []).forEach(function (f) {
      var li = document.createElement('li'), b = document.createElement('strong');
      if (Array.isArray(f)) { b.textContent = f[0]; li.appendChild(b); li.appendChild(document.createTextNode(f[1])); }
      else { b.textContent = f.name; li.appendChild(b); li.appendChild(document.createTextNode(f.desc)); }
      ul.appendChild(li);
    });
    var fq = document.getElementById('faq');
    [].slice.call(fq.querySelectorAll('details')).forEach(function (n) { n.remove(); });
    (d.faq || []).forEach(function (q) {
      var dt = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('p');
      if (Array.isArray(q)) { s.textContent = q[0]; p.textContent = q[1]; } else { s.textContent = q.q; p.textContent = q.a; }
      dt.appendChild(s); dt.appendChild(p); fq.appendChild(dt);
    });
    document.querySelector('.h-back').textContent = lang === 'en' ? UI.en.back : zh.back;
    document.querySelector('.h-btn').textContent = u.end;
    btn.textContent = u.btn;
    btn.lang = lang === 'en' ? 'zh-Hant' : 'en';
    try { localStorage.setItem('gem39HelpLang', lang); } catch (e) {}
  }
  var cur = 'zh';
  btn.addEventListener('click', function () { cur = cur === 'zh' ? 'en' : 'zh'; apply(cur); });
  var saved = null;
  try { saved = localStorage.getItem('gem39HelpLang'); } catch (e) {}
  var nav = (navigator.language || '').toLowerCase();
  if (saved === 'en' || (!saved && nav && nav.indexOf('zh') !== 0)) { cur = 'en'; apply('en'); }
})();
