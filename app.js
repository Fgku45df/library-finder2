const API_KEY = 'c7efc725dc3aa1d3082c37e116a065c1';
let currentGeo = null;
let nearbyLibraries = [];
let pollTimer = null;

// ===== タブ切替 =====
function switchTab(tab, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
  document.getElementById('tab-' + tab).classList.remove('hidden');
  btn.classList.add('active');
  clearResults();
}

function clearResults() {
  document.getElementById('status').textContent = '';
  document.getElementById('results').innerHTML = '';
  document.getElementById('book-candidates').classList.add('hidden');
}

function setStatus(msg, isError = false) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className = 'status' + (isError ? ' error' : '');
}

// ===== 図書館検索 =====
function searchByCity() {
  const pref = document.getElementById('pref-input').value.trim();
  const city = document.getElementById('city-input').value.trim();
  if (!pref && !city) { setStatus('都道府県または市区町村を入力してください', true); return; }
  setStatus('検索中...');
  document.getElementById('results').innerHTML = '';
  let url = `https://api.calil.jp/library?appkey=${API_KEY}&format=json&limit=10`;
  if (pref) url += `&pref=${encodeURIComponent(pref)}`;
  if (city) url += `&city=${encodeURIComponent(city)}`;
  url += `&callback=calilCallback`;
  loadJsonp(url);
}

function searchByLocation() {
  if (!navigator.geolocation) { setStatus('位置情報に対応していません', true); return; }
  setStatus('現在地を取得中...');
  document.getElementById('results').innerHTML = '';
  navigator.geolocation.getCurrentPosition(pos => {
    currentGeo = pos.coords;
    setStatus('近くの図書館を検索中...');
    const url = `https://api.calil.jp/library?appkey=${API_KEY}&geocode=${pos.coords.longitude},${pos.coords.latitude}&limit=10&format=json&callback=calilCallback`;
    loadJsonp(url);
  }, () => setStatus('位置情報の取得に失敗しました', true));
}

function calilCallback(data) {
  nearbyLibraries = data || [];
  const results = document.getElementById('results');
  if (!nearbyLibraries.length) {
    setStatus('');
    results.innerHTML = '<div class="empty">図書館が見つかりませんでした</div>';
    return;
  }
  setStatus(`${nearbyLibraries.length}件の図書館が見つかりました`);
  results.innerHTML = nearbyLibraries.map(lib => renderLibraryCard(lib)).join('');
}

function renderLibraryCard(lib, availability = null) {
  const availHtml = availability ? `<span class="availability ${availability.cls}">${availability.text}</span>` : '';
  const bookClass = availability ? (availability.cls === 'avail-ok' ? 'has-book' : 'no-book') : '';
  return `
    <div class="library-card ${bookClass}">
      <div class="library-name">${lib.formal || lib.short || '不明'}</div>
      <div class="library-address">📍 ${lib.address || '住所不明'}</div>
      <div class="library-meta">
        ${availHtml}
        ${lib.tel ? `<span class="tag">📞 ${lib.tel}</span>` : ''}
        ${lib.url ? `<a class="library-link" href="${lib.url}" target="_blank">🌐 ホームページ</a>` : ''}
      </div>
    </div>`;
}

// ===== 本を探す =====
function searchBook() {
  const title = document.getElementById('book-title').value.trim();
  if (!title) { setStatus('本のタイトルを入力してください', true); return; }
  setStatus('本を検索中...');
  document.getElementById('book-candidates').classList.add('hidden');
  document.getElementById('results').innerHTML = '';

  fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(title)}&langRestrict=ja&maxResults=5`)
    .then(r => r.json())
    .then(data => {
      if (!data.items || data.items.length === 0) {
        setStatus('本が見つかりませんでした', true);
        return;
      }
      showBookCandidates(data.items);
    })
    .catch(() => setStatus('本の検索に失敗しました', true));
}

function showBookCandidates(items) {
  setStatus('本を選択してください');
  const el = document.getElementById('book-candidates');
  el.classList.remove('hidden');

  const books = items.map(item => {
    const info = item.volumeInfo;
    const isbn = (info.industryIdentifiers || []).find(i => i.type === 'ISBN_13')?.identifier
               || (info.industryIdentifiers || []).find(i => i.type === 'ISBN_10')?.identifier
               || null;
    return { title: info.title, author: (info.authors || []).join(', '), isbn, thumb: info.imageLinks?.smallThumbnail };
  }).filter(b => b.isbn);

  if (!books.length) { setStatus('ISBNが取得できる本が見つかりませんでした', true); return; }

  el.innerHTML = `<h3>該当する本を選んでください</h3>` + books.map((b, i) => `
    <div class="book-item" id="book-item-${i}">
      ${b.thumb ? `<img class="book-thumb" src="${b.thumb}" alt="">` : '<div class="book-thumb"></div>'}
      <div class="book-info">
        <div class="title">${b.title}</div>
        <div class="author">${b.author || '著者不明'}</div>
        <div class="isbn">ISBN: ${b.isbn}</div>
      </div>
      <button class="check-btn" onclick="checkAvailability('${b.isbn}', ${i})">この本を探す</button>
    </div>
  `).join('');
}

function useGeoForBook() {
  if (!navigator.geolocation) { setStatus('位置情報に対応していません', true); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    currentGeo = pos.coords;
    setStatus('現在地を取得しました。本のタイトルを入力して検索してください');
  }, () => setStatus('位置情報の取得に失敗しました', true));
}

function checkAvailability(isbn, itemIdx) {
  document.querySelectorAll('.book-item').forEach(el => el.classList.remove('selected'));
  document.getElementById('book-item-' + itemIdx)?.classList.add('selected');

  const pref = document.getElementById('book-pref').value.trim();
  const city = document.getElementById('book-city').value.trim();

  setStatus('近くの図書館を検索中...');
  document.getElementById('results').innerHTML = '';

  // まず図書館リストを取得してから蔵書確認
  let libUrl = `https://api.calil.jp/library?appkey=${API_KEY}&format=json&limit=5`;
  if (currentGeo) {
    libUrl += `&geocode=${currentGeo.longitude},${currentGeo.latitude}`;
  } else if (pref || city) {
    if (pref) libUrl += `&pref=${encodeURIComponent(pref)}`;
    if (city) libUrl += `&city=${encodeURIComponent(city)}`;
  } else {
    setStatus('都道府県・市区町村を入力するか、現在地ボタンを押してください', true);
    return;
  }
  libUrl += `&callback=libForBookCallback_${isbn.replace(/-/g,'')}`;

  window[`libForBookCallback_${isbn.replace(/-/g,'')}`] = function(libs) {
    if (!libs || libs.length === 0) { setStatus('図書館が見つかりませんでした', true); return; }
    nearbyLibraries = libs;
    const systemids = [...new Set(libs.map(l => l.systemid))].join(',');
    setStatus('蔵書を確認中...');
    startAvailabilityCheck(isbn, systemids, libs);
  };

  loadJsonp(libUrl);
}

function startAvailabilityCheck(isbn, systemids, libs) {
  if (pollTimer) clearTimeout(pollTimer);
  const url = `https://api.calil.jp/check?appkey=${API_KEY}&isbn=${isbn}&systemid=${systemids}&format=json&callback=availCallback`;
  window._availData = { isbn, systemids, libs };
  loadJsonp(url);
}

function availCallback(data) {
  if (data.continue === 1) {
    // まだ処理中 → ポーリング
    setStatus('蔵書確認中...');
    pollTimer = setTimeout(() => {
      const { isbn, systemids } = window._availData;
      const url = `https://api.calil.jp/check?appkey=${API_KEY}&isbn=${isbn}&systemid=${systemids}&session=${data.session}&format=json&callback=availCallback`;
      loadJsonp(url);
    }, 2000);
    return;
  }

  // 完了
  const libs = window._availData.libs;
  const books = data.books || {};
  const isbnKey = Object.keys(books)[0];
  const bookData = isbnKey ? books[isbnKey] : {};

  let foundCount = 0;
  const html = libs.map(lib => {
    const sysData = bookData[lib.systemid];
    let availability = null;
    if (sysData) {
      const status = sysData.status;
      const libKeys = sysData.libkey || {};
      const statuses = Object.values(libKeys);
      if (status === 'OK' || status === 'Cache') {
        if (statuses.includes('貸出可')) {
          availability = { text: '✅ 貸出可', cls: 'avail-ok' };
          foundCount++;
        } else if (statuses.includes('貸出中')) {
          availability = { text: '📕 貸出中', cls: 'avail-lending' };
        } else if (statuses.length > 0) {
          availability = { text: `📘 ${statuses[0]}`, cls: 'avail-other' };
        }
      }
    }
    return renderLibraryCard(lib, availability);
  }).join('');

  setStatus(foundCount > 0 ? `${foundCount}館で貸出可能です` : '貸出可能な図書館は見つかりませんでした');
  document.getElementById('results').innerHTML = html;
}

// ===== JSONP共通 =====
function loadJsonp(url) {
  const old = document.getElementById('calil-script');
  if (old) old.remove();
  const script = document.createElement('script');
  script.id = 'calil-script';
  script.src = url;
  document.body.appendChild(script);
}
