(() => {
  const dict = {
    '簡晨光 Isaiah 的網頁總覽':'Isaiah Chien’s Websites', '跳到主要內容':'Skip to main content', '網頁總覽':'Websites',
    '這裏彙整我目前公開的網頁與工具，依主題分類，方便分享與查閱。':'My public websites and tools, grouped by topic for easy browsing and sharing.',
    '搜尋網頁名稱或說明':'Search websites', '社群連結':'Social links', '網站資訊':'Site information', '找不到符合的項目。':'No matching items found.', '無法載入連結清單，請稍後再試。':'Unable to load links. Please try again later.',
    '台中市召會特會行動報名系統':'Church in Taichung Conference Registration', '召會特會、聚會的免費線上報名工具。':'A free online registration tool for church conferences and meetings.', '進入報名系統':'Open registration', '隱私權政策':'Privacy policy', '服務條款':'Terms of service', '聯絡：':'Contact: ',
    '召會生活實行常用LINE功能整理':'LINE Tools for Church Life', '點「打開」就能在 LINE 使用；點「複製網址」可以貼到群組分享。':'Select Open to use in LINE, or Copy link to share with a group.',
    'LINE簡易活動登記建立平台':'LINE Event Registration', '群組內登記活動、愛筵帶菜、帶人接龍累計。年長聖徒可以一鍵登記。':'Register for events, love feast dishes, and guests in a group. Older saints can register with one tap.',
    'LINE網頁圖卡分享建立平台':'LINE Link Card Creator', '增加分享單一網址的顯眼可讀性，同時可在裏面填上行動資訊，自動產生邀請卡。':'Make a link easier to share and add event information to create an invitation card.',
    'LINE流通愛圖卡建立平台':'LINE Love Letter Creator', '推動題名代禱後下一步在LINE上寫封問候信關心小羊福友，聖徒們也可以彼此牧養。':'After praying for people by name, write to care for new ones and gospel friends. Saints can also shepherd one another.',
    '我的代禱卡．小區代禱牆':'My Prayer Card and District Prayer Wall', '個人題名代禱卡，加上依小排整理的小區代禱牆；點名字就能寫信關心，一鍵分享到 LINE。':'Personal prayer cards and a district prayer wall organized by small group. Select a name to write a message or share on LINE.',
    '開展隊記錄彙整代禱平台':'Outreach Records and Prayer', '出外開展時記錄接觸、叩訪、傳講人數與有效名單，自動彙整每次與累計成果，名單可直接上代禱牆。':'Record outreach contacts, visits, preaching, and names; summarize results and add names to the prayer wall.',
    '打開':'Open', '複製網址':'Copy link', '已複製':'Copied', '已複製網址，可以貼到 LINE 群組。':'Link copied. You can paste it into a LINE group.', '請長按複製這個網址：':'Press and hold to copy this link:', '已加到主畫面。':'Added to the home screen.',
    '加到手機主畫面':'Add to your home screen', '加入後，手機桌面會出現「LINE功能整理」，下次點一下就能打開。':'Add LINE Tools to your home screen for quick access.', '加入後，手機桌面會出現「服事百寶箱」，下次點一下就能打開。':'Add the Service Toolbox to your home screen for quick access.', '安裝到這支手機':'Install on this phone', '用 Safari 開啟本頁，點下方「分享」，再選「加入主畫面」。':'Open this page in Safari, tap Share, then Add to Home Screen.', '用 Chrome 開啟本頁，點右上角選單（三個點），再選「安裝應用程式」或「加到主畫面」。':'Open this page in Chrome, tap the menu, then Install app or Add to Home screen.', '若是在 LINE 裏開啟本頁，請先用右上角選單改以 Safari 或 Chrome 開啟，再加入主畫面。':'If using LINE, open this page in Safari or Chrome before adding it to your home screen.',
    '台中全時間服事百寶箱':'Taichung Full-time Service Toolbox', '點一下工具就打開；右邊「複製」可以貼到 LINE 群組分享。':'Tap a tool to open it, or select Copy to share its link in a LINE group.', '複製':'Copy', '點「打開」就能使用；點「複製網址」可以貼到 LINE 群組分享。':'Select Open to use a tool, or Copy link to share it in a LINE group.', '全部連結':'All links', '正在讀取全部連結…':'Loading links…', '弟兄姊妹推薦的連結':'Links recommended by the brothers and sisters', '以下連結由大家投稿，經審核後顯示。':'These links were submitted by users and reviewed before publication.', '新增連結':'Suggest a link', '知道好用的工具或網頁嗎？填好送出，經管理者審核後就會出現在本頁。':'Know a useful tool or website? Submit it for review.', '新增連結暫未開放。':'Link submissions are currently closed.', '名稱':'Name', '網址':'URL', '說明':'Description', '（必填）':' (required)', '（必填，http:// 或 https:// 開頭）':' (required; begin with http:// or https://)', '（選填，300 字內）':' (optional; up to 300 characters)', '請勿填寫此欄':'Leave this field blank', '送出，等候審核':'Submit for review',
    '目前無法讀取全部連結，請確認網路後重新整理。':'Unable to load links. Check your connection and reload.', '正在讀取推薦連結…':'Loading recommended links…', '目前無法讀取推薦連結，上方首頁連結仍可正常使用。':'Unable to load recommended links. The links above are still available.', '送出次數太多，請過一小時再試。':'Too many submissions. Try again in an hour.', '網址格式不正確，請用 http:// 或 https:// 開頭的完整網址。':'Enter a complete URL beginning with http:// or https://.', '請填寫名稱（80 字內）。':'Enter a name of up to 80 characters.', '說明請在 300 字內。':'The description must be at most 300 characters.', '系統忙碌中，請稍後再試。':'The system is busy. Try again later.', '請填寫名稱。':'Enter a name.', '名稱請在 80 字內。':'The name must be at most 80 characters.', '請填寫網址。':'Enter a URL.', '已送出，謝謝！經審核後就會出現在本頁。':'Submitted. Thank you! It will appear here after review.', '送出中…':'Submitting…', '尚無法確認投稿結果，請保留內容並重試。':'Unable to confirm the submission. Keep your entries and try again.', '尚無法確認投稿結果，請保留內容並檢查網路後重試。':'Unable to confirm the submission. Keep your entries, check your connection, and try again.',
    '聖經與真理研讀':'Bible and Truth Study', '詩歌與音樂':'Hymns and Music', '召會活動與報名':'Church Events and Registration', 'LINE 建立平台':'LINE Tools', '兒青與家庭':'Children, Young People, and Families', '聖經遊戲':'Bible Games', '實用工具':'Tools', '部落格':'Blog',
    '原文對照聖經':'Interlinear Bible', '可離線使用的希臘文、希伯來文原文與譯本對照聖經。':'Compare Greek and Hebrew texts with translations, including offline use.', '聖經恢復本・串珠字彙星圖':'Recovery Version Cross-Reference & Concordance Atlas', '動態可視化探索恢復本 26,000+ 串珠與中英原文字彙：3D 星圖、彩虹弧線、聖經螺旋塔、圓環星盤與串珠項鏈軌道。':'Interactive 2D/3D visualization of 26,000+ Recovery Version cross-references and bilingual/Strong’s concordance: 3D constellation, rainbow arcs, canon helix, chord wheel, and pearl-chain track.', '中英晨興聖言':'Morning Revival in Chinese and English', '今日晨興聖言：中文、英文與當天禱背綱要。':'Today’s morning revival in Chinese and English, with the daily outline for prayer and memorization.', '歷年特會訓練文獻檢索':'Conference and Training Search', '1997–2026 年特會訓練綱目、講臺信息與晨興聖言，中英雙語全文檢索。':'Search conference and training outlines, messages, and morning revival material from 1997–2026 in Chinese and English.', '信息逐字稿與會議記錄生成器':'Message Transcript and Meeting Notes', '綱要辨識排版附經文；長錄音降噪轉逐字稿，合併到綱目並匯出 Word、PDF。':'Format outlines with verses, transcribe recordings, and export to Word or PDF.',
    '看見金燈臺':'Golden Lampstands', '臺灣三百多個會所的立體地圖。到現場打卡、為會所禱告，點亮金燈臺，撥開迷霧，一同照亮全臺灣。':'A 3D map of over 300 meeting halls in Taiwan. Check in on the spot or pray for a hall to light its lampstand, clear the mist and brighten the whole island.',
    '聖經之旅':'The Bible Journey', '主恢復多語言介係詞互動學習':'Multilingual Prepositions in 3D', '用 3D 動畫看懂 28 種語言的介係詞；可旋轉、發音、測驗、並排比較，也能從經節查介系詞和字首，附希臘文、希伯來文的聖經出處。':'See the prepositions of 28 languages in animated 3D — rotate, listen, quiz and compare them side by side, look up the prepositions and prefixes in any verse, with Greek and Hebrew Bible references.', '恢復本聖經實境探索：走進創世記的 3D 現場，認識從亞當到保羅的人物，也有聖經歷史地圖。':'Walk into the 3D scenes of Genesis, meet the people of the Bible from Adam to Paul, and explore a map of Bible history.', '信息文字閱讀':'Message Reader', '聖經恢復本分類檢索':'Recovery Version by Topic', '按類別查考聖經恢復本：表號、表徵、豫表，每條解釋附出處；可用交集、聯集、排除搜尋。':'Look up the Recovery Version by category: signs, symbols and types, with a source for every explanation and AND, OR and NOT search.', '青草地上－牧養家排材料庫':'Green Pastures: Shepherding Materials Library', '牧養材料（中、英）、讀經材料（馬太、約翰福音、聖經之旅）、小排材料（中榮職場排、福音鑰字、福音問答）、福音見證與故事；可閱讀、劃重點、全站搜尋。':'Shepherding materials (Chinese and English), Bible reading (Matthew, John, Journey through the Bible), small group materials, gospel questions, testimonies and stories, with highlights and full-text search.', 'PDF、Word、TXT、照片或網址，照 LSM 綱目規則排版；可編輯、LINE 分享。':'Format PDF, Word, TXT, photos, or URLs using LSM outline conventions; edit and share on LINE.',
    '以賽亞的園地':'Isaiah’s Garden', '簡晨光的詩歌與文字園地 Isaiah\'s Garden。':'Isaiah Chien’s hymns and writings.', '譜間簡譜工作室':'Numbered Score Studio', '從錄音或譜圖編成詞譜，可試聽並匯出 Word、MP3 與 MIDI。':'Create scores from recordings or images, preview, and export Word, MP3, or MIDI.', '主恢復詩歌翻譯':'Hymn Translation', '貼上中文或英文詩歌，參考語料庫產生字數、音節相符的初譯；另有中英搜尋、韻腳檢索與恢復本經文。':'Draft hymn translations with matching syllables, search the corpus and rhymes, and consult Recovery Version verses.',
    '主恢復的民數記':'Registration in the Lord’s Recovery', '特會行動報名系統。':'Event registration for conferences.', '主恢復的民數記｜特會行動報名系統':'Registration in the Lord’s Recovery | Conference Registration', '台中的民數記':'Taichung Registration', '台中市召會行動報名與採購統計平台。':'Registration and purchasing statistics for the church in Taichung.', '行動報導協作平台':'Activity Reports', '行動報導平台':'Activity Reports', '台中市召會各會所行動報導，多人協作撰寫、整理與瀏覽。':'Write, organize, and browse activity reports together.', '建立與瀏覽台中市召會的行動報導。':'Create and browse activity reports for the church in Taichung.', '個人代禱卡與依小排整理的小區代禱牆，可分享到 LINE。':'Personal prayer cards and a district prayer wall organized by small group, shareable on LINE.', '適婚聖徒交通平台':'Marriage Fellowship for Saints', '適婚聖徒填寫資料、交託服事的父老；系統只告訴您可以找哪一位父老交通。':'Saints seeking marriage fill in their profile and entrust it to a serving elder; the site only tells you which elder to fellowship with.', '主恢復全球開展代禱地圖':'The Lord’s Recovery Global Outreach Prayer Map', '探索 3D 地球與世界地圖，瀏覽各國開展足跡與召會人數，並為有負擔的國家插旗與代禱。':'Explore a 3D globe and world map, browse outreach footprints and church numbers, and plant a flag to pray for the nations on your heart.', '全臺青年統計':'Taiwan Young People Statistics', '全臺青年聚會與受浸人數統計（2023–2026）。':'Meeting attendance and baptisms among young people in Taiwan (2023–2026).', '台中聚會統計':'Taichung Meeting Statistics', '2026 年台中市召會聚會人數年度統計。':'2026 meeting attendance statistics for the church in Taichung.', '台中全時間常用工具與連結，可投稿、經審核後顯示。':'Tools and links for full-time service in Taichung, with reviewed submissions.',
    'LINE功能整理':'LINE Tools', '召會生活實行常用的五個 LINE 建立平台，可加到手機主畫面。':'Five LINE tools for church life, available on your home screen.', '活動登記圖卡':'Event Registration Cards', '為活動建立可在 LINE 分享的登記圖卡。':'Create registration cards to share on LINE.', '網頁圖卡平台':'Link Cards', '把網頁做成可在 LINE 對話分享的圖卡。':'Create link cards to share in LINE conversations.', '流通神聖的愛':'Spread the Divine Love', '寫問候信關心福音朋友，對方在 LINE 收信、回信，把愛傳下去。':'Write to care for gospel friends, who can receive and reply on LINE.', '記錄每次出外開展的人數與名單，自動彙整，附代禱牆。':'Record and summarize outreach attendance and names, with a prayer wall.', '聖經書報共同追求':'Pursue Together', '在 LINE 群組一起讀經、讀書報，每天打卡互相激勵。':'Read the Bible and ministry books together in LINE groups with daily check-ins.', '全時間工作回報':'Full-time Service Reports', '全時間服事者每週填報工作重點，自動彙整與統計。':'Full-time serving ones report weekly activities for automatic summaries and statistics.', 'LINE 活動行事曆':'LINE Event Calendar', '用白話文或海報 AI 建立活動，連動 Google 日曆，並以 LINE 圖卡邀約回覆。':'Create events from plain text or posters with AI, sync with Google Calendar, and send LINE invitation cards for RSVPs.', '一生全時間長大':'Full-time Growing', '全時間每日晨興讀經、一週時間表與禱告簿，可和同伴一起操練。':'Daily morning revival and Bible reading, a weekly schedule, and prayer books for full-time serving ones, with companions to practice together.',
    '召會生活AR相機':'Church Life AR Camera', '打開網頁就能拍照、錄影，濾鏡會跟着臉走；還能用 AR 看真實大小的約櫃。照片和影片不會上傳。':'Take photos and videos in the browser with filters that follow your face, and see the ark of the testimony life-size in AR. Nothing is uploaded.',
    'Muse人機共創沙龍':'Muse Human-AI Co-Creation Salon', '人類與大家的 Muse 同場進入 8 座 3D 空間，支援語音聲紋、互動白板、網頁共創與 LINE 分享。':'Collaborate with people and their Muses across 8 3D spaces with live voiceprint transcription, whiteboards, web prototyping, and LINE sharing.',
    '這首我會！':'I Know This One!', '主恢復詩歌你唱我猜：旋律同步歌詞、詩歌學習圖鑑與徽章收集，透過 LINE 邀約同伴一同接唱，還有水、山、愛等意象專場、十關進階挑戰與榮譽排行榜。':'Guess and continue the lyrics of hymns from the Lord’s Recovery: melody-synced lyrics, a hymn learning collection and badges, LINE invitations to sing along with companions, imagery themes such as water, mountain and love, the ten-stage challenge and the honor leaderboard.',
    '主恢復寶寶命名大師':'Baby Naming', '依聖經和恢復本註解，為寶寶取英文名字或中文名字。':'Choose an English or Chinese baby name using the Bible and Recovery Version notes.', '家庭時光365':'Family Time 365', '給台灣兒童家庭的分齡繪本、朗讀與故事。':'Age-appropriate picture books, readings, and stories for families in Taiwan.', '兒童家長單張':'Gospel Tracts for Parents', '兒童家長福音單張動畫版。':'Animated gospel tracts for parents.', '台灣人生時光機':'Taiwan Life Time Machine', '輸入出生年，沿著台灣的時間軸走一遍你的人生：解嚴、九二一、SARS、太陽花、疫情。':'Enter your birth year and walk through your life along Taiwan\'s timeline: martial law lifted, 921 earthquake, SARS, Sunflower Movement, COVID-19.', '奶酪與蜂蜜':'Curds and Honey', '聖經之旅福音選讀：十五冊圖卡，可依課翻頁閱讀。':'A Bible journey in fifteen illustrated booklets.', 'PDB 文件工作台':'PDB Workbench', '把網頁、書報與詩歌編成電子書，製作或轉換 PDB、EPUB。':'Create and convert PDB and EPUB books from web pages, books, and hymns.', '主恢復相簿收納師':"Lord's Recovery Album Keeper", '柔和立體 Soft UI，純本機整理照片；主恢復聚會分類、滄海桑田時光比對與一鍵故事短片。':"Soft UI and private on-device photo organization, with Lord's Recovery meeting categories, comparisons across time, and one-click story videos.", 'AI額度即時儀表板':'AI Quota Dashboard', '各家 AI 的使用額度、花費與重置倒數集中一頁，可加到主畫面。':'View AI usage, costs, and reset times in one dashboard.', '嘿！你讀過聖經嗎？':'Hey! Have You Read the Bible?', '聖經與書報裝備大挑戰，福音與救恩副本不用登入就能玩。':'A Bible and ministry-book quiz. The gospel and salvation campaigns can be played without signing in.', '一生':'A Life', '抽一位聖經或召會歷史人物，沿時間軸走過他的一生。':'Draw a figure from the Bible or church history and walk through their life along a timeline.'
  };
  const original = new WeakMap();
  function detectSystemLang() {
    const list = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language];
    const first = list.find((x) => typeof x === 'string' && x.trim());
    return first && /^zh(?:-|$)/i.test(first.trim()) ? 'zh' : 'en';
  }
  let lang;
  try { lang = localStorage.getItem('lang'); } catch (_) {}
  if (lang !== 'zh' && lang !== 'zh-Hant' && lang !== 'en') lang = detectSystemLang();
  lang = lang === 'en' ? 'en' : 'zh';
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
  function translate(s) { return dict[s] || s.replace(/^版本 /, 'Version ').replace(/^網頁總覽 v(\S+)（(.*)）$/, 'Website Overview v$1 ($2)'); }
  window.siteLanguageTranslate = (s) => (lang === 'en' ? translate(s) : s);
  function translateAttribute(zh) {
    let en = translate(zh);
    if (en === zh && /^打開 /.test(zh)) en = 'Open ' + translate(zh.slice(3));
    if (en === zh && /^複製 .* 網址$/.test(zh)) en = 'Copy link for ' + translate(zh.slice(3, -3));
    return en;
  }
  function apply(root = document.body) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script,style,textarea') || (parent.closest('#shared-list') && !parent.closest('.actions'))) continue;
      let value = node.nodeValue; const old = original.get(node);
      if (!old || (value !== old.zh && value !== old.en)) {
        const trimmed = value.trim();
        if (translate(trimmed) === trimmed) continue;
        const en = value.replace(trimmed, translate(trimmed));
        original.set(node, { zh: value, en });
      }
      const pair = original.get(node);
      node.nodeValue = pair[lang];
    }
    root.querySelectorAll('[placeholder],[aria-label]').forEach((el) => {
      if (el.closest('#shared-list') && !el.closest('.actions')) return;
      for (const attr of ['placeholder', 'aria-label']) {
        if (!el.hasAttribute(attr)) continue;
        const key = `data-i18n-${attr}`;
        let zh = el.getAttribute(key);
        const current = el.getAttribute(attr);
        if (!zh || (current !== zh && current !== translateAttribute(zh))) {
          zh = current;
          el.setAttribute(key, zh);
        }
        const en = translateAttribute(zh);
        el.setAttribute(attr, lang === 'en' ? en : zh);
      }
    });
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
    const title = document.querySelector('title');
    if (title) {
      const t = title.dataset.zh || title.textContent;
      title.dataset.zh = t;
      title.textContent = lang === 'en' ? translate(t) : t;
    }
  }
  const start = () => {
    let button = document.querySelector('[data-lang-toggle]');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'lang-toggle';
      button.setAttribute('data-lang-toggle', '');
      button.textContent = '中 / EN';
      button.setAttribute('aria-label', '切換語言 中 / EN');
      button.style.cssText = 'display:block;min-width:76px;min-height:44px;margin:8px 16px 0 auto;padding:8px 14px;border:1px solid #53665a;border-radius:10px;background:#fff;color:#193b27;font-size:15px;font-weight:600;line-height:1.2;cursor:pointer';
      const target = document.querySelector('.page') || document.body;
      target.prepend(button);
    }
    button.addEventListener('click', () => {
      lang = lang === 'en' ? 'zh' : 'en';
      try { localStorage.setItem('lang', lang); } catch (_) {}
      apply();
    });
    apply();
    let scheduled = false;
    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        observer.disconnect();
        apply();
        observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
      });
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
