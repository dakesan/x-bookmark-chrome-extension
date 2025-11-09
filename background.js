// X Bookmark Exporter - Background Script (Service Worker)
// Content ScriptとPopup間のメッセージングを管理し、データを保存します

let bookmarksData = {
  bookmarks: [],
  totalCount: 0,
  lastUpdated: null
};

let exporterState = {
  isActive: false,
  isScrolling: false
};

// Content Scriptからのメッセージを受信
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('[Background] メッセージ受信:', request.type);

  switch (request.type) {
    case 'installed':
      exporterState.isActive = true;
      notifyPopup('status-changed', exporterState);
      break;

    case 'uninstalled':
      exporterState.isActive = false;
      exporterState.isScrolling = false;
      notifyPopup('status-changed', exporterState);
      break;

    case 'collection-started':
    case 'scroll-started':
      exporterState.isScrolling = true;
      notifyPopup('status-changed', exporterState);
      break;

    case 'collection-completed':
    case 'scroll-completed':
      exporterState.isScrolling = false;
      notifyPopup('status-changed', exporterState);
      notifyPopup('scroll-completed', request.data);
      break;

    case 'progress':
      bookmarksData.totalCount = request.data.totalCount;
      bookmarksData.lastUpdated = new Date().toISOString();
      notifyPopup('progress', request.data);
      break;

    case 'bookmarks-data':
      bookmarksData.bookmarks = request.data.bookmarks;
      bookmarksData.totalCount = request.data.totalCount;
      bookmarksData.lastUpdated = new Date().toISOString();
      
      // chrome.storageに保存
      chrome.storage.local.set({ bookmarksData: bookmarksData }, () => {
        console.log('[Background] ブックマークデータを保存しました');
      });
      
      notifyPopup('bookmarks-ready', bookmarksData);
      break;

    case 'cleared':
      bookmarksData = {
        bookmarks: [],
        totalCount: 0,
        lastUpdated: null
      };
      chrome.storage.local.remove('bookmarksData');
      notifyPopup('cleared', { success: true });
      break;

    case 'get-state':
      sendResponse({
        state: exporterState,
        data: bookmarksData
      });
      return true;

    case 'download-json':
      downloadAsJSON(bookmarksData);
      break;

    case 'download-csv':
      downloadAsCSV(bookmarksData);
      break;
  }

  sendResponse({ success: true });
  return true;
});

// Popupに通知を送信
function notifyPopup(type, data) {
  chrome.runtime.sendMessage({
    type: type,
    data: data
  }).catch(() => {
    // Popupが開いていない場合はエラーを無視
  });
}

// Content Scriptにメッセージを送信
async function sendToContentScript(tabId, message) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    console.error('[Background] Content Scriptへのメッセージ送信エラー:', err);
  }
}

// JSONとしてダウンロード
function downloadAsJSON(data) {
  console.log('[Background] downloadAsJSON呼び出し');
  console.log('[Background] data:', data);
  
  if (!data || !data.bookmarks || data.bookmarks.length === 0) {
    console.error('[Background] ダウンロードするデータがありません');
    console.error('[Background] data.bookmarks:', data?.bookmarks);
    console.error('[Background] data.bookmarks.length:', data?.bookmarks?.length);
    return;
  }
  console.log('[Background] JSONダウンロード開始:', data.bookmarks.length, '件');
  const exportData = {
    exported_at: new Date().toISOString(),
    total_bookmarks: data.totalCount,
    source: 'x-bookmark-exporter',
    bookmarks: data.bookmarks
  };

  const jsonString = JSON.stringify(exportData, null, 2);
  const url = 'data:application/json;charset=utf-8,' + encodeURIComponent(jsonString);
  
  const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const filename = `x-bookmarks-${timestamp}.json`;

  chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: true
  }, (downloadId) => {
    console.log('[Background] JSONダウンロード開始:', filename);
  });
}

// CSVとしてダウンロード
function downloadAsCSV(data) {
  console.log('[Background] downloadAsCSV呼び出し');
  console.log('[Background] data:', data);
  
  if (!data || !data.bookmarks || data.bookmarks.length === 0) {
    console.error('[Background] ダウンロードするデータがありません');
    console.error('[Background] data.bookmarks:', data?.bookmarks);
    console.error('[Background] data.bookmarks.length:', data?.bookmarks?.length);
    return;
  }
  console.log('[Background] CSVダウンロード開始:', data.bookmarks.length, '件');
  // CSVヘッダー
  const headers = [
    'ID',
    'URL',
    'ユーザー名',
    '表示名',
    '認証済み',
    'テキスト',
    '投稿日時',
    'リプライ数',
    'リツイート数',
    'いいね数',
    'ブックマーク数',
    '表示回数',
    'メディア数',
    'リツイート',
    '引用ツイート',
    '取得日時'
  ];

  // CSVの行を作成
  const rows = data.bookmarks.map(bookmark => {
    return [
      bookmark.id,
      bookmark.url,
      bookmark.username,
      escapeCSV(bookmark.displayName),
      bookmark.isVerified ? 'はい' : 'いいえ',
      escapeCSV(bookmark.text),
      bookmark.timestamp,
      bookmark.metrics.replies,
      bookmark.metrics.retweets,
      bookmark.metrics.likes,
      bookmark.metrics.bookmarks,
      bookmark.metrics.views,
      bookmark.media.length,
      bookmark.isRetweet ? 'はい' : 'いいえ',
      bookmark.isQuoteTweet ? 'はい' : 'いいえ',
      bookmark.capturedAt
    ].join(',');
  });

  // CSVを結合
  const csvContent = [headers.join(','), ...rows].join('\n');
  
  // BOM付きUTF-8でエンコード（Excelで正しく開くため）
  const bom = '\uFEFF';
  const csvWithBom = bom + csvContent;
  const url = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvWithBom);
  
  const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const filename = `x-bookmarks-${timestamp}.csv`;

  chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: true
  }, (downloadId) => {
    console.log('[Background] CSVダウンロード開始:', filename);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

// CSV用にテキストをエスケープ
function escapeCSV(text) {
  if (!text) return '';
  
  // 改行を空白に置換
  text = text.replace(/[\r\n]+/g, ' ');
  
  // ダブルクォートをエスケープ
  text = text.replace(/"/g, '""');
  
  // カンマ、ダブルクォート、改行が含まれる場合はダブルクォートで囲む
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    text = `"${text}"`;
  }
  
  return text;
}

// 拡張機能がインストールされたときの処理
chrome.runtime.onInstalled.addListener(() => {
  console.log('[Background] X Bookmark Exporterがインストールされました');
});
