// X Bookmark Exporter - Popup Script

let currentState = {
  isActive: false,
  isScrolling: false
};

let bookmarksData = {
  totalCount: 0,
  lastUpdated: null,
  bookmarks: []
};

// DOM要素
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const message = document.getElementById('message');
const progressBar = document.getElementById('progressBar');
const progressFill = document.getElementById('progressFill');
const bookmarkCount = document.getElementById('bookmarkCount');
const lastUpdated = document.getElementById('lastUpdated');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const exportSection = document.getElementById('exportSection');
const downloadJsonBtn = document.getElementById('downloadJsonBtn');
const downloadCsvBtn = document.getElementById('downloadCsvBtn');
const clearBtn = document.getElementById('clearBtn');
const deleteFileInput = document.getElementById('deleteFileInput');
const selectFileBtn = document.getElementById('selectFileBtn');
const fileInfo = document.getElementById('fileInfo');
const fileName = document.getElementById('fileName');
const deleteCount = document.getElementById('deleteCount');
const deleteBtn = document.getElementById('deleteBtn');
const deleteProgressBar = document.getElementById('deleteProgressBar');
const deleteProgressFill = document.getElementById('deleteProgressFill');

// 初期化
async function init() {
  console.log('[Popup] 初期化開始');
  
  // 現在のタブを取得
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  // ブックマークページかチェック
  if (!tab.url.includes('x.com/i/bookmarks') && !tab.url.includes('twitter.com/i/bookmarks')) {
    showMessage('warning', 'X（Twitter）のブックマークページを開いてください');
    startBtn.disabled = true;
    return;
  }

  // Backgroundから状態を取得
  chrome.runtime.sendMessage({ type: 'get-state' }, (response) => {
    if (response) {
      console.log('[Popup] 状態を取得:', response);
      currentState = response.state;
      bookmarksData = response.data;
      updateUI();
    }
  });

  // イベントリスナーを設定
  setupEventListeners();
}

// イベントリスナーを設定
function setupEventListeners() {
  startBtn.addEventListener('click', handleStart);
  stopBtn.addEventListener('click', handleStop);
  downloadJsonBtn.addEventListener('click', handleDownloadJson);
  downloadCsvBtn.addEventListener('click', handleDownloadCsv);
  clearBtn.addEventListener('click', handleClear);
  selectFileBtn.addEventListener('click', () => deleteFileInput.click());
  deleteFileInput.addEventListener('change', handleFileSelect);
  deleteBtn.addEventListener('click', handleDelete);

  // Backgroundからのメッセージを受信
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('[Popup] メッセージ受信:', request.type);
    
    switch (request.type) {
      case 'status-changed':
        currentState = request.data;
        updateUI();
        break;

      case 'progress':
        bookmarksData.totalCount = request.data.totalCount;
        updateProgress(request.data);
        break;

      case 'collection-completed':
      case 'scroll-completed':
        handleScrollCompleted(request.data);
        break;

      case 'bookmarks-ready':
        console.log('[Popup] ブックマークデータ受信:', request.data.totalCount, '件');
        bookmarksData = request.data;
        updateUI();
        showMessage('success', `${request.data.totalCount}件のブックマークデータの準備が完了しました`);
        break;

      case 'cleared':
        bookmarksData = { totalCount: 0, lastUpdated: null, bookmarks: [] };
        updateUI();
        showMessage('info', 'データをクリアしました');
        break;

      case 'delete-progress':
        updateDeleteProgress(request.data);
        break;

      case 'delete-completed':
        handleDeleteCompleted(request.data);
        break;
    }
  });
}

// 取得開始
async function handleStart() {
  console.log('[Popup] 取得開始');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  // Content Scriptにメッセージを送信
  chrome.tabs.sendMessage(tab.id, { type: 'start' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Popup] エラー:', chrome.runtime.lastError);
      showMessage('error', 'エラーが発生しました。ページを再読み込みしてください。');
      return;
    }
    
    currentState.isActive = true;
    currentState.isScrolling = true;
    updateUI();
    showMessage('info', 'ブックマークの取得を開始しました...');
    progressBar.classList.add('show');
  });
}

// 停止
async function handleStop() {
  console.log('[Popup] 停止');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  chrome.tabs.sendMessage(tab.id, { type: 'stop' }, (response) => {
    currentState.isActive = false;
    currentState.isScrolling = false;
    updateUI();
    showMessage('warning', '取得を停止しました');
    progressBar.classList.remove('show');
    
    // 停止後にデータを取得（1秒待機）
    console.log('[Popup] 1秒後にデータを取得します...');
    setTimeout(() => {
      console.log('[Popup] get-bookmarksメッセージを送信');
      chrome.tabs.sendMessage(tab.id, { type: 'get-bookmarks' }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('[Popup] get-bookmarksエラー:', chrome.runtime.lastError);
        } else {
          console.log('[Popup] get-bookmarksレスポンス:', response);
        }
      });
    }, 1000);
  });
}

// JSONダウンロード
function handleDownloadJson() {
  console.log('[Popup] JSONダウンロードボタンがクリックされました');
  console.log('[Popup] 現在のデータ:', bookmarksData);
  
  // データが空の場合はエラー
  if (!bookmarksData || !bookmarksData.bookmarks || bookmarksData.bookmarks.length === 0) {
    console.error('[Popup] ダウンロードするデータがありません');
    showMessage('error', 'ダウンロードするデータがありません。先にブックマークを取得してください。');
    return;
  }
  
  chrome.runtime.sendMessage({ type: 'download-json' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Popup] エラー:', chrome.runtime.lastError);
      showMessage('error', 'ダウンロードに失敗しました: ' + chrome.runtime.lastError.message);
      return;
    }
    console.log('[Popup] ダウンロードレスポンス:', response);
    showMessage('success', 'JSONファイルのダウンロードを開始しました');
  });
}

// CSVダウンロード
function handleDownloadCsv() {
  console.log('[Popup] CSVダウンロードボタンがクリックされました');
  console.log('[Popup] 現在のデータ:', bookmarksData);
  
  // データが空の場合はエラー
  if (!bookmarksData || !bookmarksData.bookmarks || bookmarksData.bookmarks.length === 0) {
    console.error('[Popup] ダウンロードするデータがありません');
    showMessage('error', 'ダウンロードするデータがありません。先にブックマークを取得してください。');
    return;
  }
  
  chrome.runtime.sendMessage({ type: 'download-csv' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Popup] エラー:', chrome.runtime.lastError);
      showMessage('error', 'ダウンロードに失敗しました: ' + chrome.runtime.lastError.message);
      return;
    }
    console.log('[Popup] ダウンロードレスポンス:', response);
    showMessage('success', 'CSVファイルのダウンロードを開始しました');
  });
}

// データクリア
async function handleClear() {
  if (!confirm('すべてのブックマークデータをクリアしますか？')) {
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  chrome.tabs.sendMessage(tab.id, { type: 'clear' }, (response) => {
    bookmarksData = { totalCount: 0, lastUpdated: null, bookmarks: [] };
    updateUI();
    showMessage('info', 'データをクリアしました');
  });
}

// スクロール完了時の処理
async function handleScrollCompleted(data) {
  console.log('[Popup] スクロール完了:', data);
  currentState.isScrolling = false;
  updateUI();
  
  showMessage('success', `完了！ ${data.totalCount}件のブックマークを取得しました`);
  progressBar.classList.remove('show');

  // ブックマークデータを取得
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  console.log('[Popup] ブックマークデータを取得中...');
  chrome.tabs.sendMessage(tab.id, { type: 'get-bookmarks' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Popup] get-bookmarksエラー:', chrome.runtime.lastError);
    } else {
      console.log('[Popup] get-bookmarksレスポンス:', response);
    }
  });
}

// 進捗更新
function updateProgress(data) {
  bookmarksData.totalCount = data.totalCount;
  bookmarkCount.textContent = data.totalCount;
  
  const now = new Date();
  lastUpdated.textContent = now.toLocaleTimeString('ja-JP', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });
  
  showMessage('info', `${data.newCount}件の新しいブックマークを取得しました`);
}

// UI更新
function updateUI() {
  console.log('[Popup] UI更新:', currentState, bookmarksData);
  
  // ステータス表示
  if (currentState.isScrolling) {
    statusDot.classList.add('active');
    statusText.textContent = '取得中...';
    startBtn.style.display = 'none';
    stopBtn.style.display = 'block';
  } else if (currentState.isActive) {
    statusDot.classList.add('active');
    statusText.textContent = '準備完了';
    startBtn.style.display = 'none';
    stopBtn.style.display = 'block';
  } else {
    statusDot.classList.remove('active');
    statusText.textContent = '待機中';
    startBtn.style.display = 'block';
    stopBtn.style.display = 'none';
  }

  // 統計表示
  bookmarkCount.textContent = bookmarksData.totalCount || 0;
  
  if (bookmarksData.lastUpdated) {
    const date = new Date(bookmarksData.lastUpdated);
    lastUpdated.textContent = date.toLocaleTimeString('ja-JP', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  } else {
    lastUpdated.textContent = '-';
  }

  // エクスポートセクション
  if (bookmarksData.totalCount > 0) {
    exportSection.style.display = 'flex';
    clearBtn.style.display = 'block';
  } else {
    exportSection.style.display = 'none';
    clearBtn.style.display = 'none';
  }
}

// メッセージ表示
function showMessage(type, text) {
  message.className = `message ${type} show`;
  message.textContent = text;

  // 5秒後に非表示
  setTimeout(() => {
    message.classList.remove('show');
  }, 5000);
}

// ファイル選択
let deleteBookmarks = [];

async function handleFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const json = JSON.parse(text);

    // JSONの形式をチェック
    if (json.bookmarks && Array.isArray(json.bookmarks)) {
      deleteBookmarks = json.bookmarks;
    } else if (Array.isArray(json)) {
      deleteBookmarks = json;
    } else {
      showMessage('error', 'JSONファイルの形式が正しくありません');
      return;
    }

    if (deleteBookmarks.length === 0) {
      showMessage('error', '削除対象のブックマークが見つかりません');
      return;
    }

    // ファイル情報を表示
    fileName.textContent = file.name;
    deleteCount.textContent = deleteBookmarks.length;
    fileInfo.style.display = 'block';
    deleteBtn.style.display = 'block';

    showMessage('success', `${deleteBookmarks.length}件の削除対象を読み込みました`);

  } catch (err) {
    console.error('[Popup] ファイル読み込みエラー:', err);
    showMessage('error', 'ファイルの読み込みに失敗しました: ' + err.message);
  }
}

// 削除実行
async function handleDelete() {
  if (deleteBookmarks.length === 0) {
    showMessage('error', '削除対象のブックマークがありません');
    return;
  }

  const confirmMessage = `${deleteBookmarks.length}件のブックマークを削除します。\nこの操作は取り消せません。よろしいですか？`;
  if (!confirm(confirmMessage)) {
    return;
  }

  console.log('[Popup] 削除開始:', deleteBookmarks.length, '件');

  // ブックマークページかチェック
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab.url.includes('x.com/i/bookmarks') && !tab.url.includes('twitter.com/i/bookmarks')) {
    showMessage('error', 'X（Twitter）のブックマークページを開いてください');
    return;
  }

  // UIを更新
  deleteBtn.disabled = true;
  selectFileBtn.disabled = true;
  deleteProgressBar.classList.add('show');

  // Content Scriptに削除リクエストを送信
  chrome.tabs.sendMessage(tab.id, {
    type: 'delete-bookmarks',
    bookmarks: deleteBookmarks
  }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Popup] エラー:', chrome.runtime.lastError);
      showMessage('error', 'エラーが発生しました。ページを再読み込みしてください。');
      deleteBtn.disabled = false;
      selectFileBtn.disabled = false;
      deleteProgressBar.classList.remove('show');
    }
  });
}

// 削除進捗更新
function updateDeleteProgress(data) {
  const progress = (data.current / data.total) * 100;
  deleteProgressFill.style.width = `${progress}%`;

  showMessage('info', `削除中... ${data.current}/${data.total}件 (${data.successCount}件成功, ${data.failedCount}件失敗)`);
}

// 削除完了
function handleDeleteCompleted(data) {
  deleteBtn.disabled = false;
  selectFileBtn.disabled = false;
  deleteProgressBar.classList.remove('show');
  deleteProgressFill.style.width = '0%';

  // ファイル情報をリセット
  fileInfo.style.display = 'none';
  deleteBtn.style.display = 'none';
  deleteFileInput.value = '';
  deleteBookmarks = [];

  showMessage('success', `削除完了: ${data.successCount}件成功, ${data.failedCount}件失敗`);
}

// 初期化実行
init();
