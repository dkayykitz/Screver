const STORAGE_KEY = 'meu_estudio_livros_v1';
const SCHEDULE_KEY = 'meu_estudio_horarios_v1';
const STYLE_KEY = 'meu_estudio_estilo_v1';
const CLOUD_URL_KEY = 'meu_estudio_firebase_url_v1';
const PUBLIC_CACHE_KEY = 'meu_estudio_public_cache_v1';
const MOD_ACTIVE_KEY = 'meu_estudio_mod_ativo_v1';
const MOD_PIN_KEY = 'meu_estudio_mod_pin_v1';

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
  return (localStorage.getItem(CLOUD_URL_KEY) || '').trim().replace(/\/$/, '');
}

function isModeratorActive() {
  return localStorage.getItem(MOD_ACTIVE_KEY) === 'true';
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

function getReviewStatus(book) {
  if (!book.isPublic) return 'private';
  if (book.reviewStatus === 'approved' || book.reviewStatus === 'rejected') {
    return book.reviewStatus;
  }
  return 'pending';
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
// SINCRONIZAÇÃO ONLINE (FIREBASE REST API)
// ==========================================
async function syncBookToCloud(book) {
  const baseUrl = getCloudUrl();
  if (!baseUrl) return;
  try {
    if (book.isPublic) {
      await fetch(`${baseUrl}/public_books/${encodeURIComponent(book.id)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...book,
          reviewStatus: getReviewStatus(book)
        })
      });
    } else {
      await fetch(`${baseUrl}/public_books/${encodeURIComponent(book.id)}.json`, {
        method: 'DELETE'
      });
    }
  } catch (err) {
    console.warn('Falha ao sincronizar com nuvem (modo offline ativo):', err);
  }
}

async function fetchAllSubmissionsFromCloud() {
  const localSubmissions = getBooks().filter(b => b.isPublic);
  const baseUrl = getCloudUrl();

  if (!baseUrl) {
    return localSubmissions;
  }

  try {
    const res = await fetch(`${baseUrl}/public_books.json`);
    if (!res.ok) throw new Error('Erro HTTP');
    const data = await res.json();
    const cloudList = data ? Object.values(data).filter(b => b && b.isPublic) : [];

    const map = new Map();
    cloudList.forEach(b => map.set(b.id, b));
    localSubmissions.forEach(b => {
      const existing = map.get(b.id);
      if (!existing || (b.updatedAt || 0) >= (existing.updatedAt || 0)) {
        map.set(b.id, b);
      }
    });

    return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    const cached = getPublicCache();
    const map = new Map();
    cached.forEach(b => map.set(b.id, b));
    localSubmissions.forEach(b => map.set(b.id, b));
    return Array.from(map.values());
  }
}

async function fetchApprovedPublicBooks() {
  const all = await fetchAllSubmissionsFromCloud();
  savePublicCache(all);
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
  let loadedPublicBooks = [];

  // Elementos Moderador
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

  toggleModModeBtn.addEventListener('click', () => {
    const savedPin = localStorage.getItem(MOD_PIN_KEY);
    const enteredPin = modPinInput.value.trim();

    if (isModeratorActive()) {
      localStorage.setItem(MOD_ACTIVE_KEY, 'false');
      modPinInput.value = '';
      updateModeratorUI();
      alert('Modo Moderador desativado.');
      return;
    }

    if (!enteredPin) {
      alert('Digite uma senha para ativar o Modo Moderador.');
      return;
    }

    if (!savedPin) {
      localStorage.setItem(MOD_PIN_KEY, enteredPin);
      localStorage.setItem(MOD_ACTIVE_KEY, 'true');
      modPinInput.value = '';
      updateModeratorUI();
      alert('Senha de moderador definida e painel 🛡️ ativado!');
    } else if (enteredPin === savedPin) {
      localStorage.setItem(MOD_ACTIVE_KEY, 'true');
      modPinInput.value = '';
      updateModeratorUI();
      alert('Acesso de moderador liberado! Toque no escudo 🛡️ no topo.');
    } else {
      alert('Senha de moderador incorreta.');
    }
  });

  async function renderModeratorPanel() {
    modPendingList.innerHTML = '<p class="hint">Buscando envios...</p>';
    const allSubs = await fetchAllSubmissionsFromCloud();

    if (allSubs.length === 0) {
      modPendingList.innerHTML = '<p class="hint">Nenhum livro enviado para publicação no momento.</p>';
      return;
    }

    modPendingList.innerHTML = '';
    allSubs.forEach(book => {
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

      item.querySelector('[data-action="approve"]').addEventListener('click', async () => {
        await updateBookModerationStatus(book, 'approved');
        renderModeratorPanel();
      });

      item.querySelector('[data-action="reject"]').addEventListener('click', async () => {
        await updateBookModerationStatus(book, 'rejected');
        renderModeratorPanel();
      });

      modPendingList.appendChild(item);
    });
  }

  async function updateBookModerationStatus(targetBook, newStatus) {
    const updatedBook = {
      ...targetBook,
      isPublic: true,
      reviewStatus: newStatus,
      reviewedAt: Date.now()
    };

    const localBooks = getBooks();
    const idx = localBooks.findIndex(b => b.id === targetBook.id);
    if (idx !== -1) {
      localBooks[idx] = updatedBook;
      saveBooks(localBooks);
    }

    await syncBookToCloud(updatedBook);
    renderBooks(searchInput.value);
    if (activeTab === 'public') {
      renderPublicBooks(searchInput.value, true);
    }
  }

  openModBtn.addEventListener('click', () => {
    moderatorModal.classList.remove('hidden');
    renderModeratorPanel();
  });

  closeModBtn.addEventListener('click', () => moderatorModal.classList.add('hidden'));

  // Modal Criar / Editar Livro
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
      const totalWords = book.chapters.reduce((acc, ch) => acc + countWords(ch.content), 0);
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
            <span>📑 ${book.chapters.length} cap.</span>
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
          if (book.isPublic) {
            await syncBookToCloud({ ...book, isPublic: false });
          }
          renderBooks(searchInput.value);
        }
      });

      booksListEl.appendChild(card);
    });
  }

  async function renderPublicBooks(filter = '', forceFetch = false) {
    if (forceFetch || loadedPublicBooks.length === 0) {
      publicBooksListEl.innerHTML = '<p style="text-align:center; color:var(--muted);">Carregando obras aprovadas...</p>';
      loadedPublicBooks = await fetchApprovedPublicBooks();
    }

    const q = filter.toLowerCase();
    const filtered = loadedPublicBooks.filter(b =>
      b.title.toLowerCase().includes(q) ||
      (b.description || '').toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q)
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

  // Upload e remoção de capa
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

  function openBookModal(bookToEdit = null) {
    editingBookId = bookToEdit ? bookToEdit.id : null;
    bookCoverInput.value = '';

    if (bookToEdit) {
      bookModalTitle.textContent = 'Editar Livro';
      createBookBtn.textContent = 'Salvar Alterações';
      bookTitleInput.value = bookToEdit.title || '';
      bookAuthorInput.value = bookToEdit.author || '';
      bookDescInput.value = bookToEdit.description || '';
      bookPublicToggle.checked = Boolean(bookToEdit.isPublic);
      tempCoverBase64 = bookToEdit.cover || '';
      if (tempCoverBase64) {
        coverPreview.style.backgroundImage = `url(${tempCoverBase64})`;
        coverPreview.innerHTML = '';
        removeCoverBtn.classList.remove('hidden');
      } else {
        coverPreview.style.backgroundImage = 'none';
        coverPreview.innerHTML = '<span>Toque para escolher imagem</span>';
        removeCoverBtn.classList.add('hidden');
      }
    } else {
      bookModalTitle.textContent = 'Novo Livro';
      createBookBtn.textContent = 'Criar Livro';
      tempCoverBase64 = '';
      coverPreview.style.backgroundImage = 'none';
      coverPreview.innerHTML = '<span>Toque para escolher imagem</span>';
      removeCoverBtn.classList.add('hidden');
      bookTitleInput.value = '';
      bookAuthorInput.value = localStorage.getItem('meu_estudio_autor_padrao') || '';
      bookDescInput.value = '';
      bookPublicToggle.checked = false;
    }

    newBookModal.classList.remove('hidden');
  }

  openNewBookBtn.addEventListener('click', () => openBookModal(null));
  closeNewBookBtn.addEventListener('click', () => newBookModal.classList.add('hidden'));
  cancelNewBookBtn.addEventListener('click', () => newBookModal.classList.add('hidden'));

  createBookBtn.addEventListener('click', async () => {
    const books = getBooks();
    const title = bookTitleInput.value.trim() || `Livro sem título #${books.length + 1}`;
    const author = bookAuthorInput.value.trim() || 'Autor Anônimo';
    const description = bookDescInput.value.trim();
    const isPublic = bookPublicToggle.checked;

    if (bookAuthorInput.value.trim()) {
      localStorage.setItem('meu_estudio_autor_padrao', bookAuthorInput.value.trim());
    }

    let targetBook = null;

    if (editingBookId) {
      const idx = books.findIndex(b => b.id === editingBookId);
      if (idx !== -1) {
        const prev = books[idx];
        const nextReviewStatus = !isPublic
          ? 'private'
          : (prev.isPublic && prev.reviewStatus === 'approved' ? 'approved' : 'pending');

        books[idx] = {
          ...prev,
          title,
          author,
          description,
          cover: tempCoverBase64,
          isPublic,
          reviewStatus: nextReviewStatus,
          updatedAt: Date.now()
        };
        targetBook = books[idx];
      }
    } else {
      targetBook = {
        id: 'book_' + Date.now(),
        title,
        author,
        description,
        cover: tempCoverBase64,
        isPublic,
        reviewStatus: isPublic ? 'pending' : 'private',
        writingSeconds: 0,
        updatedAt: Date.now(),
        chapters: [
          {
            id: 'cap_' + Date.now(),
            title: 'Capítulo 1',
            content: ''
          }
        ]
      };
      books.unshift(targetBook);
    }

    saveBooks(books);
    if (targetBook) {
      await syncBookToCloud(targetBook);
    }

    newBookModal.classList.add('hidden');
    if (activeTab === 'my') {
      renderBooks(searchInput.value);
    } else {
      renderPublicBooks(searchInput.value, true);
    }
  });

  searchInput.addEventListener('input', (e) => {
    if (activeTab === 'my') {
      renderBooks(e.target.value);
    } else {
      renderPublicBooks(e.target.value, false);
    }
  });

  // Modal Horários
  const scheduleModal = document.getElementById('scheduleModal');
  const openScheduleBtn = document.getElementById('openScheduleBtn');
  const closeScheduleBtn = document.getElementById('closeScheduleBtn');
  const requestNotifBtn = document.getElementById('requestNotifBtn');
  const notifStatusText = document.getElementById('notifStatusText');
  const addScheduleBtn = document.getElementById('addScheduleBtn');
  const scheduleListEl = document.getElementById('scheduleList');

  function updateNotifStatus() {
    if (!('Notification' in window)) {
      notifStatusText.textContent = 'Notificações não suportadas neste navegador.';
      return;
    }
    const perm = Notification.permission;
    notifStatusText.textContent =
      perm === 'granted' ? 'Avisos ativados ✓' :
      perm === 'denied' ? 'Avisos bloqueados no aparelho' : 'Avisos desativados';
  }

  function renderSchedules() {
    const list = getSchedules();
    scheduleListEl.innerHTML = '';
    if (list.length === 0) {
      scheduleListEl.innerHTML = '<li style="color:var(--muted)">Nenhum horário configurado.</li>';
      return;
    }
    list.forEach((item, idx) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <span><strong>${DAYS_MAP[item.day]}</strong> às <strong>${item.time}</strong></span>
        <button class="mini-btn" data-idx="${idx}">Remover</button>
      `;
      li.querySelector('button').addEventListener('click', () => {
        const updated = getSchedules();
        updated.splice(idx, 1);
        saveSchedules(updated);
        renderSchedules();
      });
      scheduleListEl.appendChild(li);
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
    const day = Number(document.getElementById('daySelect').value);
    const time = document.getElementById('timeInput').value;
    if (!time) return;
    const list = getSchedules();
    list.push({ day, time });
    saveSchedules(list);
    renderSchedules();
  });

  // Modal Backup & Nuvem
  const backupModal = document.getElementById('backupModal');
  const openBackupBtn = document.getElementById('openBackupBtn');
  const closeBackupBtn = document.getElementById('closeBackupBtn');
  const firebaseUrlInput = document.getElementById('firebaseUrlInput');
  const cloudStatusBadge = document.getElementById('cloudStatusBadge');
  const saveCloudConfigBtn = document.getElementById('saveCloudConfigBtn');
  const exportBackupBtn = document.getElementById('exportBackupBtn');
  const importBackupInput = document.getElementById('importBackupInput');

  function updateCloudStatusUI() {
    const url = getCloudUrl();
    firebaseUrlInput.value = url;
    cloudStatusBadge.textContent = url ? 'Nuvem Conectada ✓' : 'Modo Local';
    updateModeratorUI();
  }

  openBackupBtn.addEventListener('click', () => {
    updateCloudStatusUI();
    backupModal.classList.remove('hidden');
  });

  closeBackupBtn.addEventListener('click', () => backupModal.classList.add('hidden'));

  saveCloudConfigBtn.addEventListener('click', async () => {
    const url = firebaseUrlInput.value.trim().replace(/\/$/, '');
    localStorage.setItem(CLOUD_URL_KEY, url);
    updateCloudStatusUI();

    const publicOnes = getBooks().filter(b => b.isPublic);
    for (const b of publicOnes) {
      await syncBookToCloud(b);
    }
    alert(url ? 'Nuvem conectada e obras sincronizadas!' : 'URL removida. Usando armazenamento local.');
  });

  exportBackupBtn.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      books: getBooks(),
      schedules: getSchedules()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `estudio_escrita_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });

  importBackupInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const importedBooks = Array.isArray(parsed) ? parsed : parsed.books;
        if (!Array.isArray(importedBooks)) throw new Error('Formato inválido');

        const current = getBooks();
        const map = new Map();
        current.forEach(b => map.set(b.id, b));
        importedBooks.forEach(b => map.set(b.id, b));

        saveBooks(Array.from(map.values()));
        renderBooks(searchInput.value);
        alert('Backup restaurado com sucesso! Nenhum livro existente foi apagado.');
      } catch {
        alert('Arquivo de backup inválido.');
      }
    };
    reader.readAsText(file);
  });

  updateModeratorUI();
  renderBooks();
  startScheduleWatcher();
}

// ==========================================
// LÓGICA DO EDITOR E LEITOR (editor.htm)
// ==========================================
if (document.getElementById('editorSurface')) {
  const params = new URLSearchParams(window.location.search);
  const bookId = params.get('id');
  const isPublicReadOnly = params.get('mode') === 'public';

  let books = getBooks();
  let bookIndex = books.findIndex(b => b.id === bookId);
  let currentBook = null;

  if (bookIndex !== -1) {
    currentBook = books[bookIndex];
  } else if (isPublicReadOnly) {
    const pubCache = getPublicCache();
    currentBook = pubCache.find(b => b.id === bookId);
  }

  if (!currentBook) {
    window.location.href = 'index.html';
  }

  let currentChapterIndex = 0;

  // Elementos UI
  const headerBookTitle = document.getElementById('headerBookTitle');
  const saveStatus = document.getElementById('saveStatus');
  const chapterSelect = document.getElementById('chapterSelect');
  const chapterTitleInput = document.getElementById('chapterTitleInput');
  const editorSurface = document.getElementById('editorSurface');
  const readerSurface = document.getElementById('readerSurface');
  const readModeBtn = document.getElementById('readModeBtn');
  const editModeBtn = document.getElementById('editModeBtn');
  const publicReaderBanner = document.getElementById('publicReaderBanner');
  const readerAuthorName = document.getElementById('readerAuthorName');

  // Contadores
  const chapterWordCountEl = document.getElementById('chapterWordCount');
  const totalChaptersCountEl = document.getElementById('totalChaptersCount');
  const bookWordCountEl = document.getElementById('bookWordCount');

  headerBookTitle.textContent = currentBook.title;

  function persistCurrentChapter() {
    if (isPublicReadOnly || bookIndex === -1) return;
    if (!currentBook.chapters[currentChapterIndex]) return;
    currentBook.chapters[currentChapterIndex].title =
      chapterTitleInput.value.trim() || `Capítulo ${currentChapterIndex + 1}`;
    currentBook.chapters[currentChapterIndex].content = editorSurface.innerHTML;
    currentBook.updatedAt = Date.now();
    books[bookIndex] = currentBook;
    saveBooks(books);
    saveStatus.textContent = 'Salvo automaticamente';
    updateStats();
  }

  function updateStats() {
    const currentText = isPublicReadOnly ? (readerSurface.innerText || '') : (editorSurface.innerText || '');
    const capWords = countWords(currentText);
    chapterWordCountEl.textContent = capWords;
    totalChaptersCountEl.textContent = currentBook.chapters.length;

    let totalWords = 0;
    currentBook.chapters.forEach((ch, idx) => {
      if (idx === currentChapterIndex) {
        totalWords += capWords;
      } else {
        totalWords += countWords(ch.content);
      }
    });
    bookWordCountEl.textContent = totalWords;
  }

  function populateChapterSelect() {
    chapterSelect.innerHTML = '';
    currentBook.chapters.forEach((ch, idx) => {
      const opt = document.createElement('option');
      opt.value = idx;
      opt.textContent = ch.title || `Capítulo ${idx + 1}`;
      if (idx === currentChapterIndex) opt.selected = true;
      chapterSelect.appendChild(opt);
    });
  }

  function loadChapter(index) {
    currentChapterIndex = index;
    const ch = currentBook.chapters[index];
    chapterTitleInput.value = ch.title;
    editorSurface.innerHTML = ch.content || '';
    readerSurface.innerHTML = ch.content || '<p><em>Capítulo vazio.</em></p>';
    populateChapterSelect();
    updateStats();
  }

  if (isPublicReadOnly) {
    publicReaderBanner.classList.remove('hidden');
    readerAuthorName.textContent = currentBook.author || 'Autor Anônimo';
    saveStatus.textContent = 'Leitura Pública';
    editorSurface.classList.add('hidden');
    readerSurface.classList.remove('hidden');
    chapterTitleInput.readOnly = true;
    editModeBtn.classList.add('hidden');
    readModeBtn.classList.add('active');
    document.getElementById('addChapterBtn').classList.add('hidden');
    document.getElementById('delChapterBtn').classList.add('hidden');
    document.getElementById('editBookMetaBtn').classList.add('hidden');
    document.getElementById('timerToggleBtn').classList.add('hidden');
    document.getElementById('footerTimerControls').classList.add('hidden');
  }

  let autoSaveTimeout;
  function scheduleAutoSave() {
    if (isPublicReadOnly) return;
    saveStatus.textContent = 'Salvando...';
    clearTimeout(autoSaveTimeout);
    autoSaveTimeout = setTimeout(() => {
      persistCurrentChapter();
      if (currentBook.isPublic) syncBookToCloud(currentBook);
    }, 500);
  }

  editorSurface.addEventListener('input', () => {
    updateStats();
    scheduleAutoSave();
  });

  chapterTitleInput.addEventListener('input', () => {
    populateChapterSelect();
    scheduleAutoSave();
  });

  window.addEventListener('beforeunload', persistCurrentChapter);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persistCurrentChapter();
  });

  document.getElementById('backHomeBtn').addEventListener('click', () => {
    persistCurrentChapter();
    window.location.href = 'index.html';
  });

  chapterSelect.addEventListener('change', (e) => {
    persistCurrentChapter();
    loadChapter(Number(e.target.value));
  });

  document.getElementById('addChapterBtn').addEventListener('click', () => {
    persistCurrentChapter();
    const nextNum = currentBook.chapters.length + 1;
    currentBook.chapters.push({
      id: 'cap_' + Date.now(),
      title: `Capítulo ${nextNum}`,
      content: ''
    });
    loadChapter(currentBook.chapters.length - 1);
    persistCurrentChapter();
  });

  document.getElementById('delChapterBtn').addEventListener('click', () => {
    if (currentBook.chapters.length <= 1) {
      alert('O livro precisa ter pelo menos 1 capítulo.');
      return;
    }
    if (confirm('Excluir este capítulo?')) {
      currentBook.chapters.splice(currentChapterIndex, 1);
      const nextIdx = Math.max(0, currentChapterIndex - 1);
      loadChapter(nextIdx);
      persistCurrentChapter();
    }
  });

  readModeBtn.addEventListener('click', () => {
    persistCurrentChapter();
    readerSurface.innerHTML = editorSurface.innerHTML || '<p><em>Nada escrito ainda.</em></p>';
    editorSurface.classList.add('hidden');
    readerSurface.classList.remove('hidden');
    chapterTitleInput.readOnly = true;
    readModeBtn.classList.add('active');
    editModeBtn.classList.remove('active');
  });

  editModeBtn.addEventListener('click', () => {
    if (isPublicReadOnly) return;
    readerSurface.classList.add('hidden');
    editorSurface.classList.remove('hidden');
    chapterTitleInput.readOnly = false;
    editModeBtn.classList.add('active');
    readModeBtn.classList.remove('active');
  });

  // Modal Editar Metadados do Livro dentro do Editor
  const editorMetaModal = document.getElementById('editorMetaModal');
  const editBookMetaBtn = document.getElementById('editBookMetaBtn');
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

  let edTempCover = currentBook.cover || '';

  editBookMetaBtn.addEventListener('click', () => {
    edTempCover = currentBook.cover || '';
    edBookTitleInput.value = currentBook.title || '';
    edBookAuthorInput.value = currentBook.author || '';
    edBookDescInput.value = currentBook.description || '';
    edBookPublicToggle.checked = Boolean(currentBook.isPublic);

    if (edTempCover) {
      edCoverPreview.style.backgroundImage = `url(${edTempCover})`;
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
      edTempCover = reader.result;
      edCoverPreview.style.backgroundImage = `url(${edTempCover})`;
      edCoverPreview.innerHTML = '';
      edRemoveCoverBtn.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  });

  edRemoveCoverBtn.addEventListener('click', () => {
    edTempCover = '';
    edBookCoverInput.value = '';
    edCoverPreview.style.backgroundImage = 'none';
    edCoverPreview.innerHTML = '<span>Toque para alterar a capa</span>';
    edRemoveCoverBtn.classList.add('hidden');
  });

  closeEditorMetaBtn.addEventListener('click', () => editorMetaModal.classList.add('hidden'));
  cancelEditorMetaBtn.addEventListener('click', () => editorMetaModal.classList.add('hidden'));

  saveEditorMetaBtn.addEventListener('click', async () => {
    const wantPublic = edBookPublicToggle.checked;
    const nextReviewStatus = !wantPublic
      ? 'private'
      : (currentBook.isPublic && currentBook.reviewStatus === 'approved' ? 'approved' : 'pending');

    currentBook.title = edBookTitleInput.value.trim() || currentBook.title;
    currentBook.author = edBookAuthorInput.value.trim() || 'Autor Anônimo';
    currentBook.description = edBookDescInput.value.trim();
    currentBook.cover = edTempCover;
    currentBook.isPublic = wantPublic;
    currentBook.reviewStatus = nextReviewStatus;

    headerBookTitle.textContent = currentBook.title;
    persistCurrentChapter();
    await syncBookToCloud(currentBook);
    editorMetaModal.classList.add('hidden');
  });

  // Personalização Visual e Temas Personalizáveis
  const styleDrawer = document.getElementById('styleDrawer');
  const fontSizeRange = document.getElementById('fontSizeRange');
  const indentRange = document.getElementById('indentRange');
  const lineHeightRange = document.getElementById('lineHeightRange');
  const fontFamilySelect = document.getElementById('fontFamilySelect');
  const textAlignSelect = document.getElementById('textAlignSelect');
  const themeSelect = document.getElementById('themeSelect');

  const customThemeBox = document.getElementById('customThemeBox');
  const customBgColor = document.getElementById('customBgColor');
  const customSurfaceColor = document.getElementById('customSurfaceColor');
  const customTextColor = document.getElementById('customTextColor');
  const customAccentColor = document.getElementById('customAccentColor');
  const resetCustomThemeBtn = document.getElementById('resetCustomThemeBtn');

  function applyAndSaveStyles() {
    const customColors = {
      bg: customBgColor.value,
      surface: customSurfaceColor.value,
      text: customTextColor.value,
      accent: customAccentColor.value
    };

    const styles = {
      fontSize: fontSizeRange.value,
      indent: indentRange.value,
      lineHeight: lineHeightRange.value,
      fontFamily: fontFamilySelect.value,
      textAlign: textAlignSelect.value,
      theme: themeSelect.value,
      customColors
    };

    document.documentElement.style.setProperty('--user-font-size', styles.fontSize + 'px');
    document.documentElement.style.setProperty('--user-indent', styles.indent + 'px');
    document.documentElement.style.setProperty('--user-line-height', styles.lineHeight);
    document.documentElement.style.setProperty('--user-font-family', styles.fontFamily);
    document.documentElement.style.setProperty('--user-text-align', styles.textAlign);

    document.getElementById('fontSizeVal').textContent = styles.fontSize + 'px';
    document.getElementById('indentVal').textContent = styles.indent + 'px';
    document.getElementById('lineHeightVal').textContent = styles.lineHeight;

    document.body.classList.remove('theme-sepia', 'theme-light');
    if (styles.theme === 'sepia') {
      clearCustomCssVars();
      customThemeBox.classList.add('hidden');
      document.body.classList.add('theme-sepia');
    } else if (styles.theme === 'light') {
      clearCustomCssVars();
      customThemeBox.classList.add('hidden');
      document.body.classList.add('theme-light');
    } else if (styles.theme === 'custom') {
      customThemeBox.classList.remove('hidden');
      applyCustomColors(customColors);
    } else {
      clearCustomCssVars();
      customThemeBox.classList.add('hidden');
    }

    localStorage.setItem(STYLE_KEY, JSON.stringify(styles));
  }

  function loadSavedStyles() {
    try {
      const saved = JSON.parse(localStorage.getItem(STYLE_KEY));
      if (saved) {
        fontSizeRange.value = saved.fontSize || 18;
        indentRange.value = saved.indent || 24;
        lineHeightRange.value = saved.lineHeight || 1.6;
        fontFamilySelect.value = saved.fontFamily || 'Georgia, serif';
        textAlignSelect.value = saved.textAlign || 'left';
        themeSelect.value = saved.theme || 'dark';

        if (saved.customColors) {
          customBgColor.value = saved.customColors.bg || '#12101c';
          customSurfaceColor.value = saved.customColors.surface || '#1d1a2e';
          customTextColor.value = saved.customColors.text || '#f0eefc';
          customAccentColor.value = saved.customColors.accent || '#8b5cf6';
        }
      }
    } catch {}
    applyAndSaveStyles();
  }

  [
    fontSizeRange, indentRange, lineHeightRange,
    fontFamilySelect, textAlignSelect, themeSelect,
    customBgColor, customSurfaceColor, customTextColor, customAccentColor
  ].forEach(el => el.addEventListener('input', applyAndSaveStyles));

  resetCustomThemeBtn.addEventListener('click', () => {
    customBgColor.value = '#12101c';
    customSurfaceColor.value = '#1d1a2e';
    customTextColor.value = '#f0eefc';
    customAccentColor.value = '#8b5cf6';
    applyAndSaveStyles();
  });

  document.getElementById('stylePanelBtn').addEventListener('click', () => {
    styleDrawer.classList.toggle('hidden');
    document.getElementById('researchDrawer').classList.add('hidden');
  });

  // Cronômetro de Escrita
  const timerDisplay = document.getElementById('timerDisplay');
  const startPauseTimerBtn = document.getElementById('startPauseTimerBtn');
  const resetTimerBtn = document.getElementById('resetTimerBtn');
  let elapsedSeconds = currentBook.writingSeconds || 0;
  let timerInterval = null;

  function formatTimer(sec) {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  timerDisplay.textContent = formatTimer(elapsedSeconds);

  function toggleTimer() {
    if (isPublicReadOnly) return;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      startPauseTimerBtn.textContent = '▶';
      currentBook.writingSeconds = elapsedSeconds;
      persistCurrentChapter();
    } else {
      startPauseTimerBtn.textContent = '⏸';
      timerInterval = setInterval(() => {
        elapsedSeconds++;
        timerDisplay.textContent = formatTimer(elapsedSeconds);
        if (elapsedSeconds % 10 === 0) {
          currentBook.writingSeconds = elapsedSeconds;
          persistCurrentChapter();
        }
      }, 1000);
    }
  }

  startPauseTimerBtn.addEventListener('click', toggleTimer);
  document.getElementById('timerToggleBtn').addEventListener('click', toggleTimer);

  resetTimerBtn.addEventListener('click', () => {
    if (confirm('Zerar o cronômetro deste livro?')) {
      elapsedSeconds = 0;
      currentBook.writingSeconds = 0;
      timerDisplay.textContent = '00:00:00';
      persistCurrentChapter();
    }
  });

  // Pesquisa Direta Online (Wikipédia API + Dicionário + Google)
  const researchDrawer = document.getElementById('researchDrawer');
  const onlineQueryInput = document.getElementById('onlineQueryInput');
  const searchEngineSelect = document.getElementById('searchEngineSelect');
  const researchResults = document.getElementById('researchResults');

  document.getElementById('researchPanelBtn').addEventListener('click', () => {
    researchDrawer.classList.toggle('hidden');
    styleDrawer.classList.add('hidden');
  });

  document.getElementById('closeResearchBtn').addEventListener('click', () => {
    researchDrawer.classList.add('hidden');
  });

  async function performOnlineSearch() {
    const query = onlineQueryInput.value.trim();
    const engine = searchEngineSelect.value;
    if (!query) return;

    if (engine === 'google') {
      window.open(`https://www.google.com/search?q=${encodeURIComponent(query)}`, '_blank');
      return;
    }

    if (engine === 'dicio') {
      window.open(`https://www.dicio.com.br/pesquisa.php?q=${encodeURIComponent(query)}`, '_blank');
      return;
    }

    researchResults.innerHTML = 'Buscando na Wikipédia...';
    try {
      const url = `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Não encontrado');
      const data = await res.json();
      researchResults.innerHTML = `
        <strong>${escapeHtml(data.title)}</strong>
        <p style="margin:6px 0;">${escapeHtml(data.extract || 'Sem resumo disponível.')}</p>
        ${data.content_urls?.desktop?.page ? `<a href="${data.content_urls.desktop.page}" target="_blank">Abrir artigo completo ↗</a>` : ''}
      `;
    } catch {
      researchResults.innerHTML = `Nenhum artigo direto encontrado para "<strong>${escapeHtml(query)}</strong>". <a href="https://www.google.com/search?q=${encodeURIComponent(query)}" target="_blank">Buscar no Google ↗</a>`;
    }
  }

  document.getElementById('runOnlineSearchBtn').addEventListener('click', performOnlineSearch);
  onlineQueryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') performOnlineSearch();
  });

  loadSavedStyles();
  loadChapter(0);
}
