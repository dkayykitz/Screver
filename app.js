import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getDatabase, ref, set, get, onValue } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";
import { firebaseConfig, DEFAULT_VIDEO_ID } from "./firebase-config.js";

// Chaves do LocalStorage
const STORAGE_AUTH_KEY = "resposter_unlocked_v1";
const STORAGE_NOTES_KEY = "resposter_notes_v1";

// Inicializa Firebase com fallback seguro caso o usuário ainda não tenha colado a apiKey
let db = null;
let firebaseReady = false;

try {
  if (firebaseConfig.apiKey && firebaseConfig.apiKey !== "SUA_API_KEY") {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    firebaseReady = true;
  }
} catch (err) {
  console.warn("Firebase rodando em modo local até configurar apiKey:", err);
}

// Elementos da Interface
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const videoInput = document.getElementById("video-url-input");
const btnUnlock = document.getElementById("btn-unlock");
const authStatus = document.getElementById("auth-status");
const syncDot = document.getElementById("sync-dot");
const notesContainer = document.getElementById("notes-container");
const btnAddNote = document.getElementById("btn-add-note");
const btnSync = document.getElementById("btn-sync");
const btnLock = document.getElementById("btn-lock");

let notesState = {};

// Extrai o ID de qualquer formato de URL do YouTube ou retorna o texto limpo
function extractYouTubeId(input) {
  const clean = input.trim();
  if (!clean) return "";

  // Caso já seja o ID direto de 11 caracteres
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return clean;
  }

  // Padrões comuns: youtu.be/ID, youtube.com/watch?v=ID, shorts/ID, embed/ID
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

// Busca a senha esperada no Firebase (nó config/videoPassword) ou usa o ID padrão
async function getExpectedVideoId() {
  if (firebaseReady && db) {
    try {
      const snap = await get(ref(db, "config/videoPassword"));
      if (snap.exists() && snap.val()) {
        return String(snap.val()).trim();
      } else {
        // Registra o ID padrão automaticamente no Firebase na primeira execução
        await set(ref(db, "config/videoPassword"), DEFAULT_VIDEO_ID);
      }
    } catch (e) {
      console.warn("Erro ao ler config/videoPassword no Firebase, usando fallback local:", e);
    }
  }
  return DEFAULT_VIDEO_ID;
}

// Valida a senha/ID do vídeo
async function handleUnlock() {
  const rawValue = videoInput.value;
  const extractedId = extractYouTubeId(rawValue);

  if (!extractedId) {
    setStatus("Digite a URL ou o ID do vídeo.", "error");
    return;
  }

  setStatus("Verificando chave...", "");
  const expectedId = await getExpectedVideoId();

  if (extractedId === expectedId) {
    localStorage.setItem(STORAGE_AUTH_KEY, extractedId);
    setStatus("Acesso liberado!", "success");
    openApp();
  } else {
    setStatus("ID do vídeo incorreto. Tente novamente.", "error");
  }
}

function setStatus(msg, type) {
  authStatus.textContent = msg;
  authStatus.className = "status-msg " + (type || "");
}

function openApp() {
  authScreen.classList.remove("active");
  appScreen.classList.add("active");
  loadNotes();
}

function lockApp() {
  localStorage.removeItem(STORAGE_AUTH_KEY);
  videoInput.value = "";
  setStatus("", "");
  appScreen.classList.remove("active");
  authScreen.classList.add("active");
}

// Salva notas localmente e sincroniza com o Firebase Realtime Database
function saveNotes() {
  localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(notesState));

  if (firebaseReady && db) {
    set(ref(db, "notas"), notesState)
      .then(() => {
        syncDot.classList.add("online");
      })
      .catch((err) => {
        console.warn("Falha ao sincronizar com Firebase:", err);
        syncDot.classList.remove("online");
      });
  }
}

// Carrega notas do LocalStorage e escuta atualizações em tempo real no Firebase
function loadNotes() {
  const cached = localStorage.getItem(STORAGE_NOTES_KEY);
  if (cached) {
    try {
      notesState = JSON.parse(cached) || {};
    } catch {
      notesState = {};
    }
  }

  if (Object.keys(notesState).length === 0) {
    createNote("Bem-vindo! Arraste esta nota pela tela.", 40, 60);
  } else {
    renderNotes();
  }

  if (firebaseReady && db) {
    const notasRef = ref(db, "notas");
    onValue(
      notasRef,
      (snapshot) => {
        syncDot.classList.add("online");
        const remoteData = snapshot.val();
        if (remoteData && typeof remoteData === "object") {
          notesState = remoteData;
          localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(notesState));
          renderNotes();
        }
      },
      (error) => {
        console.warn("Erro de permissão ou rede no Firebase:", error);
        syncDot.classList.remove("online");
      }
    );
  }
}

function createNote(text = "", x = 50, y = 80) {
  const id = "note_" + Date.now();
  const colors = ["#fef08a", "#bae6fd", "#bbf7d0", "#fecdd3", "#ddd6fe"];
  const color = colors[Math.floor(Math.random() * colors.length)];

  notesState[id] = {
    id,
    text,
    x,
    y,
    color
  };

  renderNotes();
  saveNotes();
}

function deleteNote(id) {
  delete notesState[id];
  renderNotes();
  saveNotes();
}

function renderNotes() {
  notesContainer.innerHTML = "";

  Object.values(notesState).forEach((note) => {
    const el = document.createElement("div");
    el.className = "sticky-note";
    el.style.left = (note.x || 40) + "px";
    el.style.top = (note.y || 70) + "px";
    el.style.background = note.color || "#fef08a";

    const header = document.createElement("div");
    header.className = "note-header";
    header.innerHTML = `<span>Nota</span>`;

    const delBtn = document.createElement("button");
    delBtn.className = "note-delete";
    delBtn.textContent = "×";
    delBtn.onclick = () => deleteNote(note.id);
    header.appendChild(delBtn);

    const textarea = document.createElement("textarea");
    textarea.className = "note-body";
    textarea.placeholder = "Escreva aqui...";
    textarea.value = note.text || "";
    textarea.addEventListener("input", () => {
      notesState[note.id].text = textarea.value;
      saveNotes();
    });

    enableDrag(el, header, note.id);

    el.appendChild(header);
    el.appendChild(textarea);
    notesContainer.appendChild(el);
  });
}

// Suporte a arrastar no celular (touch) e mouse
function enableDrag(card, handle, noteId) {
  let startX = 0;
  let startY = 0;
  let initialLeft = 0;
  let initialTop = 0;
  let dragging = false;

  const onStart = (clientX, clientY) => {
    dragging = true;
    startX = clientX;
    startY = clientY;
    initialLeft = card.offsetLeft;
    initialTop = card.offsetTop;
    card.style.zIndex = 20;
  };

  const onMove = (clientX, clientY) => {
    if (!dragging) return;
    const dx = clientX - startX;
    const dy = clientY - startY;
    const nextX = Math.max(0, initialLeft + dx);
    const nextY = Math.max(0, initialTop + dy);
    card.style.left = nextX + "px";
    card.style.top = nextY + "px";
    notesState[noteId].x = nextX;
    notesState[noteId].y = nextY;
  };

  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    card.style.zIndex = 10;
    saveNotes();
  };

  handle.addEventListener("mousedown", (e) => onStart(e.clientX, e.clientY));
  window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
  window.addEventListener("mouseup", onEnd);

  handle.addEventListener("touchstart", (e) => {
    const touch = e.touches[0];
    onStart(touch.clientX, touch.clientY);
  }, { passive: true });

  window.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    const touch = e.touches[0];
    onMove(touch.clientX, touch.clientY);
  }, { passive: true });

  window.addEventListener("touchend", onEnd);
}

// Eventos dos botões
btnUnlock.addEventListener("click", handleUnlock);
videoInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleUnlock();
});

btnAddNote.addEventListener("click", () => {
  const offset = 40 + (Object.keys(notesState).length * 20) % 140;
  createNote("", offset, offset + 30);
});

btnSync.addEventListener("click", () => {
  saveNotes();
});

btnLock.addEventListener("click", lockApp);

// Auto-login se já desbloqueado no aparelho anteriormente
(async function init() {
  const savedAuth = localStorage.getItem(STORAGE_AUTH_KEY);
  const expectedId = await getExpectedVideoId();
  if (savedAuth && savedAuth === expectedId) {
    openApp();
  }
})();
