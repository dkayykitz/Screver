const STORAGE_KEY = 'meu_estudio_livros_v1';
const SCHEDULE_KEY = 'meu_estudio_horarios_v1';
const STYLE_KEY = 'meu_estudio_estilo_v1';
const CLOUD_URL_KEY = 'meu_estudio_firebase_url_v1';
const PUBLIC_CACHE_KEY = 'meu_estudio_public_cache_v1';
const APPROVED_IDS_KEY = 'meu_estudio_approved_ids_v1';
const MOD_ACTIVE_KEY = 'meu_estudio_mod_ativo_v1';
const MOD_PIN_KEY = 'meu_estudio_mod_pin_v1';

// URL padrão do Firebase Realtime Database para salvamento automático de livros e capítulos
const DEFAULT_FIREBASE_URL = 'https://banco-de-dar-default-rtdb.firebaseio.com';
// Chave exclusiva de acesso ao modo moderador (ID do vídeo do YouTube)
const MOD_VIDEO_KEY = 'kYGu6tpyy-Q';

const DAYS_MAP = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// ==========================================
// UTILITÁRIOS DE DADOS, MODERADOR E TEMA GLOBAL
// ==========================================
function getBooks() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveBooks(books) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
}

function getPublicCache() {
  try {
    return JSON.parse(localStorage.getItem(PUBLIC_CACHE_KEY)) || [];
  } catch {
    return [];
  }
}

function savePublicCache(books) {
  localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(books));
}

function getCloudUrl() {
  const saved = (localStorage.getItem(CLOUD_URL_KEY) || '').trim().replace(/\/$/, '');
  return saved || DEFAULT_FIREBASE_URL;
}

function isModeratorActive() {
  return localStorage.getItem(MOD_ACTIVE_KEY) === 'true';
}

function extractYouTubeVideoId(input) {
  const clean = (input || '').trim();
  if (!clean) return '';

  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return clean;
  }

  const patterns = [
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /(?:embed\/|shorts\/|v\/)([a-zA-Z0-9_-]{11})/
  ];

  for (const regex of patterns) {
    const match = clean.match(regex);
    if (match && match[1]) {
      return match[1];
    }
  }

  return clean;
}

async function getExpectedModeratorVideoId() {
  const baseUrl = getCloudUrl();
  if (baseUrl) {
    try {
      const res = await fetch(`${baseUrl}/config/mod_video_id.json`);
      if (res.ok) {
        const val = await res.json();
        if (val && typeof val === 'string' && val.trim()) {
          return val.trim();
        } else if (val === null) {
          await fetch(`${baseUrl}/config/mod_video_id.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(MOD_VIDEO_KEY)
          });
        }
      }
    } catch {
      // Fallback offline
    }
  }
  return localStorage.getItem(MOD_PIN_KEY) || MOD_VIDEO_KEY;
}

function getSchedules() {
  try {
    return JSON.parse(localStorage.getItem(SCHEDULE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveSchedules(list) {
  localStorage.setItem(SCHEDULE_KEY, JSON.stringify(list));
}

function countWords(text) {
  const clean = (text || '').replace(/<[^>]*>/g, ' ').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getApprovedIdsSet() {
  try {
    const arr = JSON.parse(localStorage.getItem(APPROVED_IDS_KEY)) || [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function setBookApprovedId(bookId, approved) {
  if (!bookId) return;
  const set = getApprovedIdsSet();
  if (approved) {
    set.add(bookId);
  } else {
    set.delete(bookId);
  }
  localStorage.setItem(APPROVED_IDS_KEY, JSON.stringify(Array.from(set)));
}

function getReviewStatus(book) {
  if (!book) return 'private';
  if (book.reviewStatus === 'approved' || book.reviewStatus === 'rejected' || book.reviewStatus === 'pending') {
    if (book.reviewStatus === 'pending' && getApprovedIdsSet().has(book.id)) {
      return 'approved';
    }
    return book.reviewStatus;
  }
  if (getApprovedIdsSet().has(book.id)) return 'approved';
  return book.isPublic ? 'pending' : 'private';
}

function pickNewerBookVersion(a, b) {
  if (!a) return b;
  if (!b) return a;
  const timeA = Math.max(a.updatedAt || 0, a.reviewedAt || 0);
  const timeB = Math.max(b.updatedAt || 0, b.reviewedAt || 0);
  const statusA = getReviewStatus(a);
  const statusB = getReviewStatus(b);

  if (timeB > timeA) {
    const merged = { ...a, ...b };
    if (statusA === 'approved' && (b.reviewedAt || 0) < (a.reviewedAt || 0) && b.reviewStatus === 'pending') {
      merged.reviewStatus = 'approved';
    }
    return merged;
  }
  if (timeA > timeB) {
    const merged = { ...b, ...a };
    if (statusB === 'approved' && (a.reviewedAt || 0) < (b.reviewedAt || 0) && a.reviewStatus === 'pending') {
      merged.reviewStatus = 'approved';
    }
    return merged;
  }
  if (statusB === 'approved' && statusA !== 'rejected') {
    return { ...a, ...b, reviewStatus: 'approved' };
  }
  if (statusA === 'approved' && statusB !== 'rejected') {
    return { ...b, ...a, reviewStatus: 'approved' };
  }
  return { ...b, ...a };
}

// Aplica tema salvo em qualquer página (index ou editor)
function applyGlobalThemeFromStorage() {
  try {
    const saved = JSON.parse(localStorage.getItem(STYLE_KEY));
    if (!saved) return;

    document.body.classList.remove('theme-sepia', 'theme-light');
    if (saved.theme === 'sepia') {
      clearCustomCssVars();
      document.body.classList.add('theme-sepia');
    } else if (saved.theme === 'light') {
      clearCustomCssVars();
      document.body.classList.add('theme-light');
    } else if (saved.theme === 'custom' && saved.customColors) {
      applyCustomColors(saved.customColors);
    } else {
      clearCustomCssVars();
    }
  } catch {}
}

function applyCustomColors(colors) {
  const root = document.documentElement.style;
  if (colors.bg) root.setProperty('--bg', colors.bg);
  if (colors.surface) {
    root.setProperty('--surface', colors.surface);
    root.setProperty('--surface-2', adjustColorBrightness(colors.surface, 14));
    root.setProperty('--border', adjustColorBrightness(colors.surface, 28));
  }
  if (colors.text) {
    root.setProperty('--text', colors.text);
    root.setProperty('--muted', colors.text + 'aa');
  }
  if (colors.accent) {
    root.setProperty('--accent', colors.accent);
  }
}

function clearCustomCssVars() {
  const root = document.documentElement.style;
  ['--bg', '--surface', '--surface-2', '--border', '--text', '--muted', '--accent'].forEach(v => {
    root.removeProperty(v);
  });
}

function adjustColorBrightness(hex, amount) {
  try {
    let col = hex.replace('#', '');
    if (col.length === 3) col = col.split('').map(c => c + c).join('');
    const num = parseInt(col, 16);
    let r = Math.min(255, Math.max(0, (num >> 16) + amount));
    let g = Math.min(255, Math.max(0, ((num >> 8) & 0x00FF) + amount));
    let b = Math.min(255, Math.max(0, (num & 0x0000FF) + amount));
    return '#' + (b | (g << 8) | (r << 16)).toString(16).padStart(6, '0');
  } catch {
    return hex;
  }
}

applyGlobalThemeFromStorage();

// ==========================================
// SINCRONIZAÇÃO AUTOMÁTICA NO FIREBASE (LIVROS, ESCRITA E PÚBLICOS)
// ==========================================
async function syncBookToCloud(book) {
  const baseUrl = getCloudUrl();
  if (!baseUrl || !book || !book.id) return false;

  const payload = {
    ...book,
    reviewStatus: getReviewStatus(book)
  };

  try {
    const resPrivate = await fetch(`${baseUrl}/books/${encodeURIComponent(book.id)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (book.isPublic) {
      await fetch(`${baseUrl}/public_books/${encodeURIComponent(book.id)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      await fetch(`${baseUrl}/public_books/${encodeURIComponent(book.id)}.json`, {
        method: 'DELETE'
      });
    }

    return resPrivate.ok;
  } catch (err) {
    console.warn('Falha ao sincronizar com nuvem (modo offline ativo):', err);
    return false;
  }
}

async function deleteBookFromCloud(bookId) {
  const baseUrl = getCloudUrl();
  if (!baseUrl || !bookId) return;
  try {
    await Promise.all([
      fetch(`${baseUrl}/books/${encodeURIComponent(bookId)}.json`, { method: 'DELETE' }),
      fetch(`${baseUrl}/public_books/${encodeURIComponent(bookId)}.json`, { method: 'DELETE' })
    ]);
  } catch (err) {
    console.warn('Falha ao remover livro da nuvem:', err);
  }
}

async function syncAllBooksFromCloud() {
  const baseUrl = getCloudUrl();
  const localBooks = getBooks();
  if (!baseUrl) return localBooks;

  try {
    const res = await fetch(`${baseUrl}/books.json`);
    if (!res.ok) return localBooks;
    const data = await res.json();
    if (!data || typeof data !== 'object') {
      for (const b of localBooks) {
        await syncBookToCloud(b);
      }
      return localBooks;
    }

    const cloudBooks = Object.values(data).filter(b => b && b.id);
    const map = new Map();

    cloudBooks.forEach(b => map.set(b.id, pickNewerBookVersion(map.get(b.id), b)));
    localBooks.forEach(localBook => {
      const mergedItem = pickNewerBookVersion(map.get(localBook.id), localBook);
      map.set(localBook.id, mergedItem);
      const remoteBook = cloudBooks.find(cb => cb.id === localBook.id);
      if (!remoteBook || (localBook.updatedAt || 0) > (remoteBook.updatedAt || 0)) {
        syncBookToCloud(mergedItem);
      }
    });

    const merged = Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    saveBooks(merged);
    return merged;
  } catch {
    return localBooks;
  }
}

function getKnownSubmissionsSnapshot() {
  const map = new Map();
  getPublicCache().forEach(b => {
    if (b && b.id && b.isPublic) {
      map.set(b.id, pickNewerBookVersion(map.get(b.id), b));
    }
  });
  getBooks().forEach(b => {
    if (b && b.id && b.isPublic) {
      map.set(b.id, pickNewerBookVersion(map.get(b.id), b));
    }
  });
  return Array.from(map.values())
    .sort((a, b) => Math.max(b.updatedAt || 0, b.reviewedAt || 0) - Math.max(a.updatedAt || 0, a.reviewedAt || 0));
}

async function fetchAllSubmissionsFromCloud() {
  const map = new Map();
  getKnownSubmissionsSnapshot().forEach(b => map.set(b.id, pickNewerBookVersion(map.get(b.id), b)));

  const baseUrl = getCloudUrl();
  if (baseUrl) {
    try {
      const [pubRes, allBooksRes] = await Promise.all([
        fetch(`${baseUrl}/public_books.json`),
        fetch(`${baseUrl}/books.json`)
      ]);

      if (pubRes.ok) {
        const pubData = await pubRes.json();
        if (pubData && typeof pubData === 'object') {
          Object.values(pubData).forEach(b => {
            if (b && b.id && b.isPublic) {
              map.set(b.id, pickNewerBookVersion(map.get(b.id), b));
            }
          });
        }
      }

      if (allBooksRes.ok) {
        const allBooksData = await allBooksRes.json();
        if (allBooksData && typeof allBooksData === 'object') {
          Object.values(allBooksData).forEach(b => {
            if (b && b.id && b.isPublic) {
              map.set(b.id, pickNewerBookVersion(map.get(b.id), b));
            }
          });
        }
      }
    } catch {
      // Mantém snapshot local/cache se houver falha de rede
    }
  }

  getBooks().forEach(b => {
    if (b && b.id && b.isPublic) {
      map.set(b.id, pickNewerBookVersion(map.get(b.id), b));
    }
  });

  const result = Array.from(map.values())
    .filter(b => b && b.id && b.isPublic)
    .sort((a, b) => Math.max(b.updatedAt || 0, b.reviewedAt || 0) - Math.max(a.updatedAt || 0, a.reviewedAt || 0));

  savePublicCache(result);
  return result;
}

async function fetchApprovedPublicBooks() {
  const all = await fetchAllSubmissionsFromCloud();
  return all.filter(b => getReviewStatus(b) === 'approved');
}

// ==========================================
// NOTIFICAÇÕES DE ROTINA DE ESCRITA
// ==========================================
function startScheduleWatcher() {
  let lastNotifiedKey = '';
  setInterval(() => {
    const now = new Date();
    const day = now.getDay();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const currentTime = `${hh}:${mm}`;
    const key = `${now.toDateString()}-${currentTime}`;

    if (lastNotifiedKey === key) return;

    const schedules = getSchedules();
    const match = schedules.find(s => Number(s.day) === day && s.time === currentTime);
    if (match) {
      lastNotifiedKey = key;
      triggerWritingNotification();
    }
  }, 15000);
}

function triggerWritingNotification() {
  const title = 'Hora de Escrever!';
  const body = 'Seu horário programado de escrita chegou. Abra seu livro e continue a história.';
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  } else {
    alert(`${title}
${body}`);
  }
}

// ==========================================
// LÓGICA DA PÁGINA INICIAL (index.html)
// ==========================================
if (document.getElementById('booksList')) {
  const booksListEl = document.getElementById('booksList');
  const emptyStateEl = document.getElementById('emptyState');
  const publicBooksListEl = document.getElementById('publicBooksList');
  const publicEmptyStateEl = document.getElementById('publicEmptyState');
  const totalBooksBadge = document.getElementById('totalBooksBadge');
  const searchInput = document.getElementById('searchInput');

  const tabMyBooks = document.getElementById('tabMyBooks');
  const tabPublicBooks = document.getElementById('tabPublicBooks');
  const myBooksSection = document.getElementById('myBooksSection');
  const publicBooksSection = document.getElementById('publicBooksSection');
  const refreshPublicBtn = document.getElementById('refreshPublicBtn');

  let activeTab = 'my';
  let loadedPublicBooks = getKnownSubmissionsSnapshot().filter(b => getReviewStatus(b) === 'approved');

  const openModBtn = document.getElementById('openModBtn');
  const moderatorModal = document.getElementById('moderatorModal');
  const closeModBtn = document.getElementById('closeModBtn');
  const modPendingList = document.getElementById('modPendingList');
  const modStatusBadge = document.getElementById('modStatusBadge');
  const modPinInput = document.getElementById('modPinInput');
  const toggleModModeBtn = document.getElementById('toggleModModeBtn');

  function updateModeratorUI() {
    const active = isModeratorActive();
    if (active) {
      openModBtn.classList.remove('hidden');
      modStatusBadge.textContent = 'Ativo ✓';
      modStatusBadge.classList.add('public-badge');
    } else {
      openModBtn.classList.add('hidden');
      modStatusBadge.textContent = 'Desativado';
      modStatusBadge.classList.remove('public-badge');
    }
  }

  toggleModModeBtn.addEventListener('click', async () => {
    if (isModeratorActive()) {
      localStorage.setItem(MOD_ACTIVE_KEY, 'false');
      modPinInput.value = '';
      updateModeratorUI();
      alert('Modo Moderador desativado.');
      return;
    }

    const enteredRaw = modPinInput.value.trim();
    if (!enteredRaw) {
      alert('Digite a chave de moderador.');
      return;
    }

    const enteredId = extractYouTubeVideoId(enteredRaw);
    const expectedId = await getExpectedModeratorVideoId();

    if (enteredId === expectedId) {
      localStorage.setItem(MOD_PIN_KEY, expectedId);
      localStorage.setItem(MOD_ACTIVE_KEY, 'true');
      modPinInput.value = '';
      updateModeratorUI();
      alert('Acesso de moderador liberado! Toque no escudo 🛡️ no topo para aprovar ou recusar livros.');
    } else {
      alert('Chave de moderador incorreta.');
    }
  });

  function upsertLocalBook(updatedBook) {
    const localBooks = getBooks();
    const idx = localBooks.findIndex(b => b.id === updatedBook.id);
    if (idx !== -1) {
      localBooks[idx] = pickNewerBookVersion(localBooks[idx], updatedBook);
    } else {
      localBooks.unshift(updatedBook);
    }
    saveBooks(localBooks);
  }

  function upsertPublicCacheBook(updatedBook) {
    const currentCache = getPublicCache();
    const cacheIdx = currentCache.findIndex(b => b.id === updatedBook.id);
    if (cacheIdx !== -1) {
      currentCache[cacheIdx] = pickNewerBookVersion(currentCache[cacheIdx], updatedBook);
    } else {
      currentCache.unshift(updatedBook);
    }
    savePublicCache(currentCache);
  }

  async function updateBookModerationStatus(targetBook, newStatus) {
    if (!isModeratorActive()) return;

    const now = Date.now();
    const updatedBook = {
      ...targetBook,
      isPublic: true,
      reviewStatus: newStatus,
      reviewedAt: now,
      updatedAt: Math.max(now, (targetBook.updatedAt || 0) + 1)
    };

    setBookApprovedId(updatedBook.id, newStatus === 'approved');
    upsertLocalBook(updatedBook);
    upsertPublicCacheBook(updatedBook);

    if (newStatus === 'approved') {
      const idx = loadedPublicBooks.findIndex(b => b.id === updatedBook.id);
      if (idx !== -1) {
        loadedPublicBooks[idx] = updatedBook;
      } else {
        loadedPublicBooks.unshift(updatedBook);
      }
    } else {
      loadedPublicBooks = loadedPublicBooks.filter(b => b.id !== updatedBook.id);
    }

    renderBooks(searchInput.value);
    if (activeTab === 'public') {
      renderPublicBooks(searchInput.value, false);
    }

    await syncBookToCloud(updatedBook);
  }

  function buildModeratorCard(book, allSubs) {
    const status = getReviewStatus(book);
    const statusLabel =
      status === 'approved' ? '<span class="badge public-badge">Aprovado</span>' :
      status === 'rejected' ? '<span class="badge rejected-badge">Recusado</span>' :
      '<span class="badge pending-badge">Pendente</span>';

    const item = document.createElement('div');
    item.className = 'mod-item';
    item.innerHTML = `
      <div class="mod-item-header">
        <strong>${escapeHtml(book.title)}</strong>
        ${statusLabel}
      </div>
      <div class="hint" style="margin-bottom:4px;">Autor: <strong>${escapeHtml(book.author || 'Anônimo')}</strong> • ${(book.chapters || []).length} cap.</div>
      <p class="hint" style="margin:0;">${escapeHtml(book.description || 'Sem sinopse.')}</p>
      <div class="mod-item-actions">
        <button class="mini-btn" data-action="read">👁️ Ler</button>
        <button class="mini-btn approve" data-action="approve">✓ Aprovar</button>
        <button class="mini-btn reject" data-action="reject">✕ Recusar</button>
      </div>
    `;

    item.querySelector('[data-action="read"]').addEventListener('click', () => {
      savePublicCache(allSubs);
      window.location.href = `editor.htm?id=${encodeURIComponent(book.id)}&mode=public`;
    });

    const approveBtn = item.querySelector('[data-action="approve"]');
    const rejectBtn = item.querySelector('[data-action="reject"]');

    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      rejectBtn.disabled = true;
      const now = Date.now();
      const nextBook = {
        ...book,
        isPublic: true,
        reviewStatus: 'approved',
        reviewedAt: now,
        updatedAt: Math.max(now, (book.updatedAt || 0) + 1)
      };
      const nextSubs = allSubs.map(b => b.id === nextBook.id ? nextBook : b);
      const updatedCard = buildModeratorCard(nextBook, nextSubs);
      item.replaceWith(updatedCard);
      await updateBookModerationStatus(nextBook, 'approved');
    });

    rejectBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      rejectBtn.disabled = true;
      const now = Date.now();
      const nextBook = {
        ...book,
        isPublic: true,
        reviewStatus: 'rejected',
        reviewedAt: now,
        updatedAt: Math.max(now, (book.updatedAt || 0) + 1)
      };
      const nextSubs = allSubs.map(b => b.id === nextBook.id ? nextBook : b);
      const updatedCard = buildModeratorCard(nextBook, nextSubs);
      item.replaceWith(updatedCard);
      await updateBookModerationStatus(nextBook, 'rejected');
    });

    return item;
  }

  async function renderModeratorPanel() {
    if (!isModeratorActive()) {
      moderatorModal.classList.add('hidden');
      return;
    }

    const initialList = getKnownSubmissionsSnapshot();
    if (initialList.length > 0) {
      modPendingList.innerHTML = '';
      initialList.forEach(book => modPendingList.appendChild(buildModeratorCard(book, initialList)));
    } else {
      modPendingList.innerHTML = '<p class="hint">Buscando envios...</p>';
    }

    const allSubs = await fetchAllSubmissionsFromCloud();

    if (allSubs.length === 0) {
      modPendingList.innerHTML = '<p class="hint">Nenhum livro enviado para publicação no momento.</p>';
      return;
    }

    modPendingList.innerHTML = '';
    allSubs.forEach(book => {
      modPendingList.appendChild(buildModeratorCard(book, allSubs));
    });
  }

  openModBtn.addEventListener('click', () => {
    if (!isModeratorActive()) return;
    moderatorModal.classList.remove('hidden');
    renderModeratorPanel();
  });

  closeModBtn.addEventListener('click', () => moderatorModal.classList.add('hidden'));

  const newBookModal = document.getElementById('newBookModal');
  const bookModalTitle = document.getElementById('bookModalTitle');
  const openNewBookBtn = document.getElementById('openNewBookBtn');
  const closeNewBookBtn = document.getElementById('closeNewBookBtn');
  const cancelNewBookBtn = document.getElementById('cancelNewBookBtn');
  const createBookBtn = document.getElementById('createBookBtn');
  const bookCoverInput = document.getElementById('bookCoverInput');
  const coverPreview = document.getElementById('coverPreview');
  const removeCoverBtn = document.getElementById('removeCoverBtn');
  const bookTitleInput = document.getElementById('bookTitleInput');
  const bookAuthorInput = document.getElementById('bookAuthorInput');
  const bookDescInput = document.getElementById('bookDescInput');
  const bookPublicToggle = document.getElementById('bookPublicToggle');

  let tempCoverBase64 = '';
  let editingBookId = null;

  function renderBooks(filter = '') {
    const books = getBooks();
    totalBooksBadge.textContent = `${books.length} ${books.length === 1 ? 'obra' : 'obras'}`;

    const q = filter.toLowerCase();
    const filtered = books.filter(b =>
      b.title.toLowerCase().includes(q) ||
      (b.description || '').toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q)
    );

    booksListEl.innerHTML = '';
    if (filtered.length === 0) {
      emptyStateEl.classList.remove('hidden');
      return;
    }
    emptyStateEl.classList.add('hidden');

    filtered.forEach(book => {
      const totalWords = (book.chapters || []).reduce((acc, ch) => acc + countWords(ch.content), 0);
      const card = document.createElement('div');
      card.className = 'book-card';

      const coverHtml = book.cover
        ? `<img src="${book.cover}" alt="Capa">`
        : `<span>📘</span>`;

      const rev = getReviewStatus(book);
      const statusBadge =
        rev === 'approved' ? `<span class="badge public-badge">Público ✓</span>` :
        rev === 'pending' ? `<span class="badge pending-badge">Em revisão</span>` :
        rev === 'rejected' ? `<span class="badge rejected-badge">Recusado</span>` : '';

      card.innerHTML = `
        <div class="book-cover-thumb">${coverHtml}</div>
        <div class="book-info">
          <div class="book-title-row">
            <h3>${escapeHtml(book.title)}</h3>
            ${statusBadge}
          </div>
          <p>${escapeHtml(book.description || 'Sem descrição.')}</p>
          <div class="book-stats-row">
            <span>📑 ${(book.chapters || []).length} cap.</span>
            <span>✍️ ${totalWords} palavras</span>
          </div>
        </div>
        <div class="card-actions">
          <button class="edit-book-btn" title="Editar capa e detalhes" data-id="${book.id}">✏️</button>
          <button class="delete-book-btn" title="Excluir livro" data-id="${book.id}">🗑️</button>
        </div>
      `;

      card.addEventListener('click', (e) => {
        if (e.target.closest('.card-actions')) return;
        window.location.href = `editor.htm?id=${encodeURIComponent(book.id)}`;
      });

      card.querySelector('.edit-book-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openBookModal(book);
      });

      card.querySelector('.delete-book-btn').addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm(`Deseja excluir "${book.title}"?`)) {
          const updated = getBooks().filter(item => item.id !== book.id);
          saveBooks(updated);
          renderBooks(searchInput.value);
          await deleteBookFromCloud(book.id);
        }
      });

      booksListEl.appendChild(card);
    });
  }

  function paintPublicBooksList(booksArray, filter = '') {
    const q = filter.toLowerCase();
    const filtered = (booksArray || []).filter(b =>
      b &&
      b.isPublic &&
      getReviewStatus(b) === 'approved' &&
      (
        b.title.toLowerCase().includes(q) ||
        (b.description || '').toLowerCase().includes(q) ||
        (b.author || '').toLowerCase().includes(q)
      )
    );

    publicBooksListEl.innerHTML = '';
    if (filtered.length === 0) {
      publicEmptyStateEl.classList.remove('hidden');
      return;
    }
    publicEmptyStateEl.classList.add('hidden');

    filtered.forEach(book => {
      const totalWords = (book.chapters || []).reduce((acc, ch) => acc + countWords(ch.content), 0);
      const card = document.createElement('div');
      card.className = 'book-card';

      const coverHtml = book.cover
        ? `<img src="${book.cover}" alt="Capa">`
        : `<span>📖</span>`;

      card.innerHTML = `
        <div class="book-cover-thumb">${coverHtml}</div>
        <div class="book-info">
          <div class="book-title-row">
            <h3>${escapeHtml(book.title)}</h3>
            <span class="badge public-badge">Ler</span>
          </div>
          <p>${escapeHtml(book.description || 'Sem sinopse.')}</p>
          <div class="book-stats-row">
            <span>✍️ ${escapeHtml(book.author || 'Autor Anônimo')}</span>
            <span>📑 ${(book.chapters || []).length} cap.</span>
            <span>📝 ${totalWords} palavras</span>
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        window.location.href = `editor.htm?id=${encodeURIComponent(book.id)}&mode=public`;
      });

      publicBooksListEl.appendChild(card);
    });
  }

  async function renderPublicBooks(filter = '', forceFetch = false) {
    const instantApproved = getKnownSubmissionsSnapshot().filter(b => b.isPublic && getReviewStatus(b) === 'approved');
    if (instantApproved.length > 0) {
      loadedPublicBooks = instantApproved;
      paintPublicBooksList(loadedPublicBooks, filter);
    } else if (loadedPublicBooks.length > 0) {
      paintPublicBooksList(loadedPublicBooks, filter);
    } else {
      paintPublicBooksList([], filter);
    }

    if (forceFetch) {
      const freshApproved = await fetchApprovedPublicBooks();
      if (freshApproved.length > 0) {
        loadedPublicBooks = freshApproved;
      } else if (instantApproved.length > 0) {
        loadedPublicBooks = instantApproved;
      }
      paintPublicBooksList(loadedPublicBooks, searchInput.value);
    }
  }

  tabMyBooks.addEventListener('click', () => {
    activeTab = 'my';
    tabMyBooks.classList.add('active');
    tabPublicBooks.classList.remove('active');
    myBooksSection.classList.remove('hidden');
    publicBooksSection.classList.add('hidden');
    renderBooks(searchInput.value);
  });

  tabPublicBooks.addEventListener('click', () => {
    activeTab = 'public';
    tabPublicBooks.classList.add('active');
    tabMyBooks.classList.remove('active');
    publicBooksSection.classList.remove('hidden');
    myBooksSection.classList.add('hidden');
    renderPublicBooks(searchInput.value, true);
  });

  refreshPublicBtn.addEventListener('click', () => {
    renderPublicBooks(searchInput.value, true);
  });

  bookCoverInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      tempCoverBase64 = reader.result;
      coverPreview.style.backgroundImage = `url(${tempCoverBase64})`;
      coverPreview.innerHTML = '';
      removeCoverBtn.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  removeCoverBtn.addEventListener('click', () => {
    tempCoverBase64 = '';
    bookCoverInput.value = '';
    coverPreview.style.backgroundImage = 'none';
    coverPreview.innerHTML = '<span>Toque para escolher imagem</span>';
    removeCoverBtn.classList.add('hidden');
  });

  function openBookModal(book = null) {
    editingBookId = book ? book.id : null;
    bookModalTitle.textContent = book ? 'Editar Livro' : 'Novo Livro';
    bookTitleInput.value = book ? book.title : '';
    bookAuthorInput.value = book ? (book.author || '') : '';
    bookDescInput.value = book ? (book.description || '') : '';
    bookPublicToggle.checked = book ? Boolean(book.isPublic) : false;

    if (book && book.cover) {
      tempCoverBase64 = book.cover;
      coverPreview.style.backgroundImage = `url(${book.cover})`;
      coverPreview.innerHTML = '';
      removeCoverBtn.classList.remove('hidden');
    } else {
      tempCoverBase64 = '';
      bookCoverInput.value = '';
      coverPreview.style.backgroundImage = 'none';
      coverPreview.innerHTML = '<span>Toque para escolher imagem</span>';
      removeCoverBtn.classList.add('hidden');
    }

    newBookModal.classList.remove('hidden');
  }

  function closeBookModal() {
    newBookModal.classList.add('hidden');
    editingBookId = null;
  }

  openNewBookBtn.addEventListener('click', () => openBookModal(null));
  closeNewBookBtn.addEventListener('click', closeBookModal);
  cancelNewBookBtn.addEventListener('click', closeBookModal);

  createBookBtn.addEventListener('click', async () => {
    const title = bookTitleInput.value.trim();
    if (!title) {
      alert('Digite o nome do livro.');
      return;
    }

    const author = bookAuthorInput.value.trim() || 'Autor Anônimo';
    const description = bookDescInput.value.trim();
    const isPublic = bookPublicToggle.checked;
    const books = getBooks();

    let savedBook;

    if (editingBookId) {
      const idx = books.findIndex(b => b.id === editingBookId);
      if (idx !== -1) {
        const prev = books[idx];
        savedBook = {
          ...prev,
          title,
          author,
          description,
          cover: tempCoverBase64,
          isPublic,
          reviewStatus: isPublic ? (prev.reviewStatus === 'approved' ? 'approved' : 'pending') : 'private',
          updatedAt: Date.now()
        };
        books[idx] = savedBook;
      }
    } else {
      savedBook = {
        id: 'book_' + Date.now(),
        title,
        author,
        description,
        cover: tempCoverBase64,
        isPublic,
        reviewStatus: isPublic ? 'pending' : 'private',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        chapters: [
          {
            id: 'chap_' + Date.now(),
            title: 'Capítulo 1',
            content: ''
          }
        ]
      };
      books.unshift(savedBook);
    }

    saveBooks(books);
    if (savedBook && savedBook.isPublic) {
      upsertPublicCacheBook(savedBook);
    }
    closeBookModal();
    renderBooks(searchInput.value);

    if (savedBook) {
      await syncBookToCloud(savedBook);
    }
  });

  searchInput.addEventListener('input', () => {
    if (activeTab === 'my') {
      renderBooks(searchInput.value);
    } else {
      paintPublicBooksList(loadedPublicBooks, searchInput.value);
    }
  });

  const openScheduleBtn = document.getElementById('openScheduleBtn');
  const scheduleModal = document.getElementById('scheduleModal');
  const closeScheduleBtn = document.getElementById('closeScheduleBtn');
  const notifStatusText = document.getElementById('notifStatusText');
  const requestNotifBtn = document.getElementById('requestNotifBtn');
  const daySelect = document.getElementById('daySelect');
  const timeInput = document.getElementById('timeInput');
  const addScheduleBtn = document.getElementById('addScheduleBtn');
  const scheduleList = document.getElementById('scheduleList');

  function updateNotifStatus() {
    if (!('Notification' in window)) {
      notifStatusText.textContent = 'Notificações não suportadas neste navegador.';
      requestNotifBtn.classList.add('hidden');
      return;
    }
    if (Notification.permission === 'granted') {
      notifStatusText.textContent = 'Avisos ativados ✓';
      requestNotifBtn.classList.add('hidden');
    } else if (Notification.permission === 'denied') {
      notifStatusText.textContent = 'Avisos bloqueados no aparelho.';
      requestNotifBtn.classList.add('hidden');
    } else {
      notifStatusText.textContent = 'Permissão pendente';
      requestNotifBtn.classList.remove('hidden');
    }
  }

  function renderSchedules() {
    const list = getSchedules();
    scheduleList.innerHTML = '';
    if (list.length === 0) {
      scheduleList.innerHTML = '<li style="color:var(--muted);">Nenhum horário agendado.</li>';
      return;
    }
    list.forEach((item, index) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <span><strong>${DAYS_MAP[Number(item.day)]}</strong> às <strong>${item.time}</strong></span>
        <button class="mini-btn reject" data-idx="${index}">Remover</button>
      `;
      li.querySelector('button').addEventListener('click', () => {
        const updated = getSchedules().filter((_, i) => i !== index);
        saveSchedules(updated);
        renderSchedules();
      });
      scheduleList.appendChild(li);
    });
  }

  openScheduleBtn.addEventListener('click', () => {
    updateNotifStatus();
    renderSchedules();
    scheduleModal.classList.remove('hidden');
  });
  closeScheduleBtn.addEventListener('click', () => scheduleModal.classList.add('hidden'));

  requestNotifBtn.addEventListener('click', async () => {
    if ('Notification' in window) {
      await Notification.requestPermission();
      updateNotifStatus();
    }
  });

  addScheduleBtn.addEventListener('click', () => {
    const day = Number(daySelect.value);
    const time = timeInput.value;
    if (!time) return;
    const list = getSchedules();
    list.push({ day, time });
    saveSchedules(list);
    renderSchedules();
  });

  const openBackupBtn = document.getElementById('openBackupBtn');
  const backupModal = document.getElementById('backupModal');
  const closeBackupBtn = document.getElementById('closeBackupBtn');
  const cloudStatusBadge = document.getElementById('cloudStatusBadge');
  const firebaseUrlInput = document.getElementById('firebaseUrlInput');
  const saveCloudConfigBtn = document.getElementById('saveCloudConfigBtn');
  const exportBackupBtn = document.getElementById('exportBackupBtn');
  const importBackupInput = document.getElementById('importBackupInput');

  function updateCloudUI() {
    const url = getCloudUrl();
    firebaseUrlInput.value = url;
    if (url) {
      cloudStatusBadge.textContent = 'Firebase Conectado';
      cloudStatusBadge.classList.add('public-badge');
    } else {
      cloudStatusBadge.textContent = 'Modo Local';
      cloudStatusBadge.classList.remove('public-badge');
    }
  }

  openBackupBtn.addEventListener('click', () => {
    updateCloudUI();
    updateModeratorUI();
    backupModal.classList.remove('hidden');
  });
  closeBackupBtn.addEventListener('click', () => backupModal.classList.add('hidden'));

  saveCloudConfigBtn.addEventListener('click', async () => {
    const url = firebaseUrlInput.value.trim().replace(/\/$/, '') || DEFAULT_FIREBASE_URL;
    localStorage.setItem(CLOUD_URL_KEY, url);
    updateCloudUI();

    await syncAllBooksFromCloud();
    renderBooks(searchInput.value);

    alert('Conectado ao Firebase e todos os seus livros foram sincronizados!');
  });

  exportBackupBtn.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      books: getBooks(),
      schedules: getSchedules()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estudio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  importBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        if (Array.isArray(data.books)) {
          saveBooks(data.books);
          for (const b of data.books) {
            await syncBookToCloud(b);
          }
        }
        if (Array.isArray(data.schedules)) {
          saveSchedules(data.schedules);
        }
        renderBooks(searchInput.value);
        alert('Backup restaurado e sincronizado com o Firebase!');
        backupModal.classList.add('hidden');
      } catch {
        alert('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
  });

  updateModeratorUI();
  renderBooks();
  syncAllBooksFromCloud().then(() => {
    renderBooks(searchInput.value);
    fetchApprovedPublicBooks().then(approved => {
      if (approved.length > 0) {
        loadedPublicBooks = approved;
        if (activeTab === 'public') {
          paintPublicBooksList(loadedPublicBooks, searchInput.value);
        }
      }
    });
  });
  startScheduleWatcher();
}

// ==========================================
// LÓGICA DO EDITOR / LEITOR (editor.htm)
// ==========================================
if (document.getElementById('editorSurface')) {
  const params = new URLSearchParams(window.location.search);
  const bookId = params.get('id');
  const isPublicReadOnly = params.get('mode') === 'public';

  let allBooks = getBooks();
  let currentBook = allBooks.find(b => b.id === bookId);

  if (!currentBook && isPublicReadOnly) {
    const cached = getPublicCache();
    currentBook = cached.find(b => b.id === bookId);
  }

  if (!currentBook) {
    alert('Livro não encontrado.');
    window.location.href = 'index.html';
  }

  let currentChapterIndex = 0;
  let saveTimeout = null;

  const backHomeBtn = document.getElementById('backHomeBtn');
  const headerBookTitle = document.getElementById('headerBookTitle');
  const saveStatus = document.getElementById('saveStatus');
  const readModeBtn = document.getElementById('readModeBtn');
  const editModeBtn = document.getElementById('editModeBtn');
  const chapterSelect = document.getElementById('chapterSelect');
  const addChapterBtn = document.getElementById('addChapterBtn');
  const delChapterBtn = document.getElementById('delChapterBtn');
  const editBookMetaBtn = document.getElementById('editBookMetaBtn');
  const publicReaderBanner = document.getElementById('publicReaderBanner');
  const readerAuthorName = document.getElementById('readerAuthorName');
  const chapterTitleInput = document.getElementById('chapterTitleInput');
  const editorSurface = document.getElementById('editorSurface');
  const readerSurface = document.getElementById('readerSurface');

  const chapterWordCount = document.getElementById('chapterWordCount');
  const totalChaptersCount = document.getElementById('totalChaptersCount');
  const bookWordCount = document.getElementById('bookWordCount');

  const timerDisplay = document.getElementById('timerDisplay');
  const startPauseTimerBtn = document.getElementById('startPauseTimerBtn');
  const resetTimerBtn = document.getElementById('resetTimerBtn');
  let timerSeconds = 0;
  let timerInterval = null;

  function formatTimer(sec) {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  startPauseTimerBtn.addEventListener('click', () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      startPauseTimerBtn.textContent = '▶';
    } else {
      startPauseTimerBtn.textContent = '⏸';
      timerInterval = setInterval(() => {
        timerSeconds++;
        timerDisplay.textContent = formatTimer(timerSeconds);
      }, 1000);
    }
  });

  resetTimerBtn.addEventListener('click', () => {
    clearInterval(timerInterval);
    timerInterval = null;
    timerSeconds = 0;
    timerDisplay.textContent = '00:00:00';
    startPauseTimerBtn.textContent = '▶';
  });

  const stylePanelBtn = document.getElementById('stylePanelBtn');
  const styleDrawer = document.getElementById('styleDrawer');
  const fontSizeRange = document.getElementById('fontSizeRange');
  const fontSizeVal = document.getElementById('fontSizeVal');
  const indentRange = document.getElementById('indentRange');
  const indentVal = document.getElementById('indentVal');
  const lineHeightRange = document.getElementById('lineHeightRange');
  const lineHeightVal = document.getElementById('lineHeightVal');
  const fontFamilySelect = document.getElementById('fontFamilySelect');
  const textAlignSelect = document.getElementById('textAlignSelect');
  const themeSelect = document.getElementById('themeSelect');
  const customThemeBox = document.getElementById('customThemeBox');
  const customBgColor = document.getElementById('customBgColor');
  const customSurfaceColor = document.getElementById('customSurfaceColor');
  const customTextColor = document.getElementById('customTextColor');
  const customAccentColor = document.getElementById('customAccentColor');
  const resetCustomThemeBtn = document.getElementById('resetCustomThemeBtn');

  function loadEditorStyles() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STYLE_KEY)) || {};
    } catch {}

    const fontSize = saved.fontSize || 18;
    const indent = saved.indent !== undefined ? saved.indent : 24;
    const lineHeight = saved.lineHeight || 1.6;
    const fontFamily = saved.fontFamily || 'Georgia, serif';
    const textAlign = saved.textAlign || 'left';
    const theme = saved.theme || 'dark';

    fontSizeRange.value = fontSize;
    fontSizeVal.textContent = fontSize + 'px';
    indentRange.value = indent;
    indentVal.textContent = indent + 'px';
    lineHeightRange.value = lineHeight;
    lineHeightVal.textContent = lineHeight;
    fontFamilySelect.value = fontFamily;
    textAlignSelect.value = textAlign;
    themeSelect.value = theme;

    if (saved.customColors) {
      customBgColor.value = saved.customColors.bg || '#12101c';
      customSurfaceColor.value = saved.customColors.surface || '#1d1a2e';
      customTextColor.value = saved.customColors.text || '#f0eefc';
      customAccentColor.value = saved.customColors.accent || '#8b5cf6';
    }

    customThemeBox.classList.toggle('hidden', theme !== 'custom');
    applyEditorTypography({ fontSize, indent, lineHeight, fontFamily, textAlign });
  }

  function applyEditorTypography({ fontSize, indent, lineHeight, fontFamily, textAlign }) {
    const root = document.documentElement.style;
    root.setProperty('--user-font-size', fontSize + 'px');
    root.setProperty('--user-indent', indent + 'px');
    root.setProperty('--user-line-height', lineHeight);
    root.setProperty('--user-font-family', fontFamily);
    root.setProperty('--user-text-align', textAlign);
  }

  function saveEditorStyles() {
    const data = {
      fontSize: Number(fontSizeRange.value),
      indent: Number(indentRange.value),
      lineHeight: Number(lineHeightRange.value),
      fontFamily: fontFamilySelect.value,
      textAlign: textAlignSelect.value,
      theme: themeSelect.value,
      customColors: {
        bg: customBgColor.value,
        surface: customSurfaceColor.value,
        text: customTextColor.value,
        accent: customAccentColor.value
      }
    };
    localStorage.setItem(STYLE_KEY, JSON.stringify(data));
    applyEditorTypography(data);
    applyGlobalThemeFromStorage();
  }

  [fontSizeRange, indentRange, lineHeightRange, fontFamilySelect, textAlignSelect, themeSelect, customBgColor, customSurfaceColor, customTextColor, customAccentColor].forEach(el => {
    el.addEventListener('input', () => {
      fontSizeVal.textContent = fontSizeRange.value + 'px';
      indentVal.textContent = indentRange.value + 'px';
      lineHeightVal.textContent = lineHeightRange.value;
      customThemeBox.classList.toggle('hidden', themeSelect.value !== 'custom');
      saveEditorStyles();
    });
  });

  resetCustomThemeBtn.addEventListener('click', () => {
    customBgColor.value = '#12101c';
    customSurfaceColor.value = '#1d1a2e';
    customTextColor.value = '#f0eefc';
    customAccentColor.value = '#8b5cf6';
    saveEditorStyles();
  });

  stylePanelBtn.addEventListener('click', () => {
    styleDrawer.classList.toggle('hidden');
    researchDrawer.classList.add('hidden');
  });

  const researchPanelBtn = document.getElementById('researchPanelBtn');
  const researchDrawer = document.getElementById('researchDrawer');
  const closeResearchBtn = document.getElementById('closeResearchBtn');
  const onlineQueryInput = document.getElementById('onlineQueryInput');
  const searchEngineSelect = document.getElementById('searchEngineSelect');
  const runOnlineSearchBtn = document.getElementById('runOnlineSearchBtn');
  const researchResults = document.getElementById('researchResults');

  researchPanelBtn.addEventListener('click', () => {
    researchDrawer.classList.toggle('hidden');
    styleDrawer.classList.add('hidden');
  });
  closeResearchBtn.addEventListener('click', () => researchDrawer.classList.add('hidden'));

  runOnlineSearchBtn.addEventListener('click', async () => {
    const q = onlineQueryInput.value.trim();
    if (!q) return;
    const engine = searchEngineSelect.value;

    if (engine === 'wiki') {
      researchResults.innerHTML = 'Buscando na Wikipédia...';
      try {
        const res = await fetch(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        researchResults.innerHTML = `
          <strong>${escapeHtml(data.title || q)}</strong>
          <p>${escapeHtml(data.extract || 'Sem resumo disponível.')}</p>
          ${data.content_urls ? `<a href="${data.content_urls.desktop.page}" target="_blank">Abrir artigo completo ↗</a>` : ''}
        `;
      } catch {
        researchResults.innerHTML = `Nenhum artigo direto encontrado. <a href="https://pt.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}" target="_blank">Pesquisar "${escapeHtml(q)}" na Wikipédia ↗</a>`;
      }
    } else if (engine === 'dicio') {
      researchResults.innerHTML = `<a href="https://www.dicio.com.br/pesquisa.php?q=${encodeURIComponent(q)}" target="_blank">Ver significado e sinônimos de "${escapeHtml(q)}" no Dicio ↗</a>`;
    } else {
      researchResults.innerHTML = `<a href="https://www.google.com/search?q=${encodeURIComponent(q)}" target="_blank">Pesquisar "${escapeHtml(q)}" no Google ↗</a>`;
    }
  });

  function renderChapterSelector() {
    chapterSelect.innerHTML = '';
    currentBook.chapters.forEach((ch, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = ch.title || `Capítulo ${idx + 1}`;
      chapterSelect.appendChild(opt);
    });
    chapterSelect.value = currentChapterIndex;
    totalChaptersCount.textContent = currentBook.chapters.length;
  }

  function loadChapter(index) {
    currentChapterIndex = index;
    const ch = currentBook.chapters[currentChapterIndex];
    chapterTitleInput.value = ch.title || '';
    editorSurface.innerHTML = ch.content || '';
    readerSurface.innerHTML = ch.content || '<p style="color:var(--muted);">Capítulo vazio.</p>';
    renderChapterSelector();
    updateWordStats();
  }

  function updateWordStats() {
    const ch = currentBook.chapters[currentChapterIndex];
    const chWords = countWords(ch.content);
    const totalWords = currentBook.chapters.reduce((acc, item) => acc + countWords(item.content), 0);
    chapterWordCount.textContent = chWords;
    bookWordCount.textContent = totalWords;
  }

  async function persistCurrentBook() {
    if (isPublicReadOnly) return;
    currentBook.updatedAt = Date.now();
    const idx = allBooks.findIndex(b => b.id === currentBook.id);
    if (idx !== -1) {
      allBooks[idx] = currentBook;
      saveBooks(allBooks);
    }

    saveStatus.textContent = 'Sincronizando...';
    const synced = await syncBookToCloud(currentBook);
    saveStatus.textContent = synced ? 'Salvo na nuvem ✓' : 'Salvo no aparelho (offline)';
  }

  function scheduleAutoSave() {
    if (isPublicReadOnly) return;
    saveStatus.textContent = 'Salvando...';
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(persistCurrentBook, 700);
  }

  chapterTitleInput.addEventListener('input', () => {
    if (isPublicReadOnly) return;
    currentBook.chapters[currentChapterIndex].title = chapterTitleInput.value;
    renderChapterSelector();
    scheduleAutoSave();
  });

  editorSurface.addEventListener('input', () => {
    if (isPublicReadOnly) return;
    currentBook.chapters[currentChapterIndex].content = editorSurface.innerHTML;
    readerSurface.innerHTML = editorSurface.innerHTML;
    updateWordStats();
    scheduleAutoSave();
  });

  chapterSelect.addEventListener('change', () => {
    loadChapter(Number(chapterSelect.value));
  });

  addChapterBtn.addEventListener('click', async () => {
    if (isPublicReadOnly) return;
    const nextNum = currentBook.chapters.length + 1;
    currentBook.chapters.push({
      id: 'chap_' + Date.now(),
      title: `Capítulo ${nextNum}`,
      content: ''
    });
    loadChapter(currentBook.chapters.length - 1);
    await persistCurrentBook();
  });

  delChapterBtn.addEventListener('click', async () => {
    if (isPublicReadOnly) return;
    if (currentBook.chapters.length <= 1) {
      alert('O livro precisa ter pelo menos um capítulo.');
      return;
    }
    if (confirm('Excluir este capítulo?')) {
      currentBook.chapters.splice(currentChapterIndex, 1);
      const nextIdx = Math.max(0, currentChapterIndex - 1);
      loadChapter(nextIdx);
      await persistCurrentBook();
    }
  });

  function setMode(mode) {
    if (mode === 'read') {
      readModeBtn.classList.add('active');
      editModeBtn.classList.remove('active');
      editorSurface.classList.add('hidden');
      readerSurface.classList.remove('hidden');
      chapterTitleInput.readOnly = true;
      readerSurface.innerHTML = currentBook.chapters[currentChapterIndex].content || '<p style="color:var(--muted);">Capítulo vazio.</p>';
    } else {
      if (isPublicReadOnly) return;
      editModeBtn.classList.add('active');
      readModeBtn.classList.remove('active');
      readerSurface.classList.add('hidden');
      editorSurface.classList.remove('hidden');
      chapterTitleInput.readOnly = false;
    }
  }

  readModeBtn.addEventListener('click', () => setMode('read'));
  editModeBtn.addEventListener('click', () => setMode('edit'));

  const editorMetaModal = document.getElementById('editorMetaModal');
  const closeEditorMetaBtn = document.getElementById('closeEditorMetaBtn');
  const cancelEditorMetaBtn = document.getElementById('cancelEditorMetaBtn');
  const saveEditorMetaBtn = document.getElementById('saveEditorMetaBtn');
  const edBookCoverInput = document.getElementById('edBookCoverInput');
  const edCoverPreview = document.getElementById('edCoverPreview');
  const edRemoveCoverBtn = document.getElementById('edRemoveCoverBtn');
  const edBookTitleInput = document.getElementById('edBookTitleInput');
  const edBookAuthorInput = document.getElementById('edBookAuthorInput');
  const edBookDescInput = document.getElementById('edBookDescInput');
  const edBookPublicToggle = document.getElementById('edBookPublicToggle');
  let tempEdCover = '';

  editBookMetaBtn.addEventListener('click', () => {
    if (isPublicReadOnly) return;
    edBookTitleInput.value = currentBook.title;
    edBookAuthorInput.value = currentBook.author || '';
    edBookDescInput.value = currentBook.description || '';
    edBookPublicToggle.checked = Boolean(currentBook.isPublic);
    tempEdCover = currentBook.cover || '';

    if (tempEdCover) {
      edCoverPreview.style.backgroundImage = `url(${tempEdCover})`;
      edCoverPreview.innerHTML = '';
      edRemoveCoverBtn.classList.remove('hidden');
    } else {
      edCoverPreview.style.backgroundImage = 'none';
      edCoverPreview.innerHTML = '<span>Toque para alterar a capa</span>';
      edRemoveCoverBtn.classList.add('hidden');
    }
    editorMetaModal.classList.remove('hidden');
  });

  edBookCoverInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      tempEdCover = reader.result;
      edCoverPreview.style.backgroundImage = `url(${tempEdCover})`;
      edCoverPreview.innerHTML = '';
      edRemoveCoverBtn.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  edRemoveCoverBtn.addEventListener('click', () => {
    tempEdCover = '';
    edBookCoverInput.value = '';
    edCoverPreview.style.backgroundImage = 'none';
    edCoverPreview.innerHTML = '<span>Toque para alterar a capa</span>';
    edRemoveCoverBtn.classList.add('hidden');
  });

  closeEditorMetaBtn.addEventListener('click', () => editorMetaModal.classList.add('hidden'));
  cancelEditorMetaBtn.addEventListener('click', () => editorMetaModal.classList.add('hidden'));

  saveEditorMetaBtn.addEventListener('click', async () => {
    const newTitle = edBookTitleInput.value.trim();
    if (!newTitle) {
      alert('O livro precisa de um título.');
      return;
    }
    currentBook.title = newTitle;
    currentBook.author = edBookAuthorInput.value.trim() || 'Autor Anônimo';
    currentBook.description = edBookDescInput.value.trim();
    currentBook.cover = tempEdCover;
    currentBook.isPublic = edBookPublicToggle.checked;

    if (currentBook.isPublic) {
      currentBook.reviewStatus = currentBook.reviewStatus === 'approved' ? 'approved' : 'pending';
    } else {
      currentBook.reviewStatus = 'private';
    }

    headerBookTitle.textContent = currentBook.title;
    await persistCurrentBook();
    editorMetaModal.classList.add('hidden');
  });

  backHomeBtn.addEventListener('click', async () => {
    await persistCurrentBook();
    window.location.href = 'index.html';
  });

  headerBookTitle.textContent = currentBook.title;
  loadEditorStyles();
  loadChapter(0);

  if (isPublicReadOnly) {
    publicReaderBanner.classList.remove('hidden');
    readerAuthorName.textContent = currentBook.author || 'Anônimo';
    editModeBtn.classList.add('hidden');
    addChapterBtn.classList.add('hidden');
    delChapterBtn.classList.add('hidden');
    editBookMetaBtn.classList.add('hidden');
    saveStatus.textContent = 'Modo Leitura';
    setMode('read');
  } else {
    startScheduleWatcher();
  }
}
