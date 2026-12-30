// 官網後台的欄位設定：網站上每一段文字、每一張照片，在後台對應到哪一格、要怎麼填。
// 要在網站上加一個新欄位：先在 site-src/src/render.mjs 用到它，再在這裡加一格，後台就會出現。
// 欄位種類：
//   text 一行字｜textarea 一段字（換行＝分段）｜date 日期（2026-12-09，也可以寫「114-2」這種文字）
//   select 下拉選單｜url 網址｜email｜photo 選一張照片｜photos 選多張照片（可排順序）
//   list 一組可以新增、刪除、排順序的項目（每一項裡面又有欄位）｜group 一組固定的欄位
const STATUS = [['done', '已完成'], ['trial', '試辦'], ['doing', '進行中'], ['study', '研議中'], ['school', '校方回覆'], ['stuck', '推不動']];
const VERIFY = { k: 'verify', t: 'text', label: '還沒確認的地方', help: '寫了就會在預覽顯示黃色「待確認」；確認好了請清空。發布時會提醒還有幾個沒清。', optional: true };

export const SECTIONS = [
  {
    key: 'hero', title: '首頁照片', where: '網站最上面，滿版輪播的大照片、大標和副標',
    anchor: '#top',
    fields: [
      { k: 'title', t: 'text', label: '大標', max: 8, help: '字很大，建議 5 個字。' },
      { k: 'lede', t: 'textarea', label: '副標', max: 60, help: '大標下面那一句，用一句話說學生會是什麼。' },
      { k: 'slides', t: 'list', label: '輪播照片', itemLabel: '照片', min: 1, max: 8, summary: 'caption',
        help: '每 6.5 秒換一張。建議放 3～6 張橫式照片，第一張最重要（打開網站第一眼看到的）。',
        fields: [
          { k: 'photo', t: 'photo', label: '照片', orient: 'landscape' },
          { k: 'caption', t: 'text', label: '照片說明', max: 24, help: '顯示在右下角，例如「聖誕露天電影院，草坡會場」。日期和攝影者會自動從照片庫帶出來。' }
        ] }
    ]
  },
  {
    key: 'intro', title: '學生會簡介', where: '首頁照片下面的第一段文字和「最近」列表',
    anchor: '#intro',
    fields: [
      { k: 'body', t: 'textarea', label: '簡介', rows: 6, max: 260, help: '第一段會用大字顯示，第二段以後用一般大小。Google 和 AI 常常直接引用這段，請寫事實，不要寫口號。' },
      { k: 'bodyVerify', t: 'text', label: '還沒確認的地方', optional: true },
      { k: 'latestHeading', t: 'text', label: '右邊列表的標題', max: 8 },
      { k: 'latest', t: 'list', label: '最近的事', itemLabel: '一件事', max: 6, summary: 'text', newItem: { date: '', text: '', href: '#impact' },
        help: '放最近一兩個月的事，最多 6 件，越新的放越上面。',
        fields: [
          { k: 'date', t: 'date', label: '日期' },
          { k: 'text', t: 'text', label: '一句話', max: 30 },
          { k: 'href', t: 'select', label: '點了跳到哪裡', options: [['#rights', '權益進度'], ['#forum', '八長座談'], ['#impact', '活動成果'], ['#press', '媒體報導'], ['#photos', '照片'], ['#partner', '合作'], ['#about', '組成'], ['https://nccusa.tw/scarf/preorder/', '畢業領巾預購頁']] }
        ] }
    ]
  },
  {
    key: 'rights', title: '權益進度', where: '「我們在跟學校談的事」：權益部四組的議題',
    anchor: '#rights',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 14 },
      { k: 'lede', t: 'textarea', label: '標題下面的說明', max: 80 },
      { k: 'updated', t: 'date', label: '資料更新到哪一天', help: '每次更新議題進度，記得改這一天。' },
      { k: 'groups', t: 'list', label: '小組', itemLabel: '小組', summary: 'name', fixed: true,
        help: '每一組一個分頁。照片會在切換分頁時用長條轉場換過去。',
        fields: [
          { k: 'name', t: 'text', label: '小組名稱', max: 4 },
          { k: 'cover', t: 'photo', label: '代表照片', orient: 'landscape' },
          { k: 'coverCaption', t: 'text', label: '代表照片的說明', optional: true, max: 24, help: '不填就用照片庫裡的活動名稱。' },
          { k: 'summary', t: 'text', label: '這組在管什麼', max: 24 },
          { k: 'office', t: 'text', label: '對口單位', max: 40 },
          { k: 'issues', t: 'list', label: '議題', itemLabel: '議題', summary: 'title', newItem: { title: '', status: 'doing', date: '', body: '' },
            help: '最新、最重要的放上面。做完的事不要刪，改成「已完成」。',
            fields: [
              { k: 'title', t: 'text', label: '議題名稱', max: 18 },
              { k: 'status', t: 'select', label: '狀態', options: STATUS },
              { k: 'date', t: 'date', label: '最後更新' },
              { k: 'body', t: 'textarea', label: '做到哪裡', max: 160, help: '寫具體的事：誰說了什麼、哪天、下一步是什麼。' },
              VERIFY
            ] }
        ] },
      { k: 'failedHeading', t: 'text', label: '「推不動的事」標題', max: 10 },
      { k: 'failedLede', t: 'text', label: '「推不動的事」說明', max: 40 },
      { k: 'failed', t: 'list', label: '推不動的事', itemLabel: '一件事', summary: 'title', newItem: { title: '', reason: '', term: '' },
        fields: [
          { k: 'title', t: 'text', label: '是什麼', max: 16 },
          { k: 'reason', t: 'textarea', label: '為什麼推不動', max: 80 },
          { k: 'term', t: 'text', label: '哪一屆', max: 8 }
        ] }
    ]
  },
  {
    key: 'rights', path: 'forum', id: 'forum', title: '八長座談', where: '「八長座談，學校怎麼回答」',
    anchor: '#forum',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 16 },
      { k: 'date', t: 'date', label: '座談日期' },
      { k: 'place', t: 'text', label: '地點', max: 12 },
      { k: 'photo', t: 'photo', label: '照片' },
      { k: 'body', t: 'textarea', label: '說明', max: 140 },
      { k: 'answers', t: 'list', label: '各處室的回答', itemLabel: '處室', summary: 'office', newItem: { office: '', items: [] },
        fields: [
          { k: 'office', t: 'text', label: '處室', max: 8 },
          { k: 'items', t: 'list', label: '問題和回答', itemLabel: '一題', summary: 'q', newItem: { q: '', a: '' },
            fields: [{ k: 'q', t: 'text', label: '問題', max: 30 }, { k: 'a', t: 'textarea', label: '學校的回答', max: 140 }] }
        ] }
    ]
  },
  {
    key: 'impact', title: '活動成果', where: '「活動辦得怎麼樣」：每個活動的照片、數字和狀態',
    anchor: '#impact',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 14 },
      { k: 'lede', t: 'textarea', label: '說明', max: 80 },
      { k: 'events', t: 'list', label: '活動', itemLabel: '活動', summary: 'title', newItem: { album: '', title: '', date: '', place: '', photo: '', status: '結案整理中', summary: '', metrics: [] },
        help: '第一個活動會放大顯示，其他兩個一排。建議放最近 3～5 個。',
        fields: [
          { k: 'title', t: 'text', label: '活動名稱', max: 18 },
          { k: 'date', t: 'date', label: '日期' },
          { k: 'place', t: 'text', label: '地點或規模', max: 20 },
          { k: 'status', t: 'select', label: '狀態', options: [['籌備中', '籌備中'], ['進行中', '進行中'], ['結案整理中', '結案整理中'], ['已結案', '已結案']] },
          { k: 'photo', t: 'photo', label: '主照片' },
          { k: 'album', t: 'album', label: '「看這場的照片」要開哪個相簿', help: '相簿就是照片庫裡的活動分類。' },
          { k: 'summary', t: 'textarea', label: '一兩句介紹', max: 100 },
          { k: 'metrics', t: 'list', label: '數字', itemLabel: '數字', summary: 'label', max: 4, newItem: { pre: '', value: '', unit: '', label: '' },
            help: '只放有來源、可以公開的數字。例：前綴「約」、數字「45」、單位「萬元」、說明「贊助總值」。',
            fields: [
              { k: 'pre', t: 'text', label: '前綴', optional: true, max: 3 },
              { k: 'value', t: 'text', label: '數字', max: 8 },
              { k: 'unit', t: 'text', label: '單位', optional: true, max: 6 },
              { k: 'label', t: 'text', label: '說明', max: 16 }
            ] },
          { k: 'sponsor', t: 'group', label: '贊助組成長條圖', optional: true, help: '單位是萬元。不需要長條圖就全部留空。',
            fields: [
              { k: 'total', t: 'number', label: '總值' }, { k: 'cash', t: 'number', label: '現金' },
              { k: 'public', t: 'number', label: '其中公部門' }, { k: 'goods', t: 'number', label: '物資' }
            ] },
          { k: 'note', t: 'text', label: '小字備註', optional: true, max: 60 },
          VERIFY
        ] }
    ]
  },
  {
    key: 'press', title: '媒體報導', where: '「媒體怎麼報」：一則重點記者會和新聞連結',
    anchor: '#press',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 10 },
      { k: 'story', t: 'group', label: '重點報導', fields: [
        { k: 'title', t: 'text', label: '事件名稱', max: 16 },
        { k: 'date', t: 'date', label: '日期' },
        { k: 'place', t: 'text', label: '地點', max: 12 },
        { k: 'photo', t: 'photo', label: '照片' },
        { k: 'body', t: 'textarea', label: '發生了什麼', max: 220, help: '寫我們說了什麼、調查結果是什麼。數字要和新聞原文一致。' },
        { k: 'responses', t: 'textarea', label: '政府或學校的回應', optional: true, max: 120 }
      ] },
      { k: 'items', t: 'list', label: '新聞連結', itemLabel: '一則新聞', summary: 'title', newItem: { date: '', outlet: '', title: '', url: '' },
        help: '標題請照新聞原本的標題，一字不改。',
        fields: [
          { k: 'date', t: 'date', label: '日期' },
          { k: 'outlet', t: 'text', label: '媒體', max: 10 },
          { k: 'title', t: 'text', label: '新聞標題（照原文）', max: 60 },
          { k: 'url', t: 'url', label: '新聞網址' }
        ] }
    ]
  },
  {
    key: 'photos', title: '照片長廊', where: '「近期概覽」：可以左右拖的照片列，由新到舊',
    anchor: '#photos',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 12 },
      { k: 'lede', t: 'text', label: '右邊的小字', max: 40 },
      { k: 'items', t: 'photos', label: '照片', help: '直的、橫的都可以，會照原本比例排。網站上會自動由新到舊排（看照片或相簿的日期），同一天的照片照這裡的順序。建議 15～30 張。' }
    ]
  },
  {
    key: 'partner', title: '合作洽詢', where: '「想跟學生會合作」：給廠商、品牌看的區塊',
    anchor: '#partner',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 12 },
      { k: 'lede', t: 'textarea', label: '說明', max: 120 },
      { k: 'cta', t: 'text', label: '按鈕文字', max: 10 },
      { k: 'factsHeading', t: 'text', label: '數字區標題', max: 12 },
      { k: 'facts', t: 'list', label: '觸及數字', itemLabel: '數字', summary: 'label', max: 8, newItem: { value: '', label: '' },
        fields: [{ k: 'value', t: 'text', label: '數字', max: 10 }, { k: 'label', t: 'text', label: '說明', max: 20 }] },
      { k: 'factsNote', t: 'text', label: '數字來源', max: 50, help: '一定要寫數字是哪一天、誰整理的。' },
      { k: 'ways', t: 'list', label: '合作方式', itemLabel: '方式', summary: 'title', newItem: { title: '', body: '' },
        fields: [{ k: 'title', t: 'text', label: '名稱', max: 6 }, { k: 'body', t: 'textarea', label: '說明', max: 60 }] },
      { k: 'steps', t: 'textarea', label: '怎麼開始', max: 100 },
      { k: 'faq', t: 'list', label: '常見問題', itemLabel: '一題', summary: 'q', newItem: { q: '', a: '' },
        help: 'Google 和 AI 會直接讀這些問答，問題請寫成廠商真的會問的句子。',
        fields: [{ k: 'q', t: 'text', label: '問題', max: 24 }, { k: 'a', t: 'textarea', label: '回答', max: 120 }] }
    ]
  },
  {
    key: 'about', title: '學生會的組成', where: '三個機關和各部門的說明',
    anchor: '#about',
    fields: [
      { k: 'heading', t: 'text', label: '標題', max: 10 },
      { k: 'organs', t: 'list', label: '機關', itemLabel: '機關', summary: 'name', newItem: { name: '', body: '' },
        fields: [{ k: 'name', t: 'text', label: '名稱', max: 8 }, { k: 'body', t: 'textarea', label: '說明', max: 60 }] },
      { k: 'departments', t: 'list', label: '部門', itemLabel: '部門', summary: 'name', newItem: { name: '', body: '' },
        help: '換屆或改組時記得更新。',
        fields: [{ k: 'name', t: 'text', label: '名稱', max: 10 }, { k: 'body', t: 'textarea', label: '在做什麼', max: 60 }] }
    ]
  },
  {
    key: 'closing', title: '結尾照片', where: '頁尾上面那張滿版照片',
    anchor: '#main',
    fields: [
      { k: 'photo', t: 'photo', label: '照片', orient: 'landscape' },
      { k: 'text', t: 'text', label: '照片上的大字', max: 12 },
      { k: 'caption', t: 'text', label: '照片說明', max: 24 }
    ]
  },
  {
    key: 'site', title: '網站基本資料', where: '頁尾、搜尋結果、分享連結時顯示的資料',
    anchor: '#main',
    fields: [
      { k: 'name', t: 'text', label: '全名' },
      { k: 'shortName', t: 'text', label: '簡稱' },
      { k: 'enName', t: 'text', label: '英文名稱' },
      { k: 'term', t: 'text', label: '屆別', help: '換屆時改這裡，例如「第 28 屆，116 學年度」。' },
      { k: 'description', t: 'textarea', label: '網站介紹', max: 120, help: 'Google 搜尋結果下面那段灰字，也是 AI 認識學生會的第一句話。' },
      { k: 'shareText', t: 'text', label: '分享連結的文字', max: 40, optional: true, help: '把網址貼到 LINE、FB、Threads、Discord 時，預覽卡標題下面那行字。可以寫標語；空白就用「為了你，更在意」。Google 搜尋結果仍用上面的網站介紹。' },
      { k: 'email', t: 'email', label: '聯絡信箱' },
      { k: 'address', t: 'text', label: '地址' },
      { k: 'instagram', t: 'url', label: 'Instagram 網址' },
      { k: 'facebook', t: 'url', label: 'Facebook 網址', optional: true },
      { k: 'threads', t: 'url', label: 'Threads 網址', optional: true },
      { k: 'credit', t: 'text', label: '照片沒寫攝影者時顯示的名字' },
      { k: 'creditVerify', t: 'text', label: '攝影者署名的待確認說明', optional: true },
      { k: 'updated', t: 'date', label: '網站內容更新到哪一天', help: '發布時會自動改成發布那天。' }
    ]
  }
];

export const PHOTO_STATUS = [
  ['ok', '可以公開', '確認過畫面、攝影者同意、可辨識的同學也同意了'],
  ['check', '待確認', '還在確認肖像或攝影者同意；預覽看得到，正式網站不會出現'],
  ['hide', '不要用', '不會出現在網站上，但保留在照片庫']
];
