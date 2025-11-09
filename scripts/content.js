// X Bookmark Exporter - Content Script
// このスクリプトはContent Scriptとして実行され、Injected ScriptとBackground間の橋渡しをします

(function() {
  'use strict';

  // Injected Scriptをページに注入
  function injectScript() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('scripts/injected.js');
    script.onload = function() {
      this.remove();
    };
    (document.head || document.documentElement).appendChild(script);
  }

  // ページコンテキストからのメッセージを受信
  window.addEventListener('message', function(event) {
    // 同じウィンドウからのメッセージのみ処理
    if (event.source !== window) return;
    
    // Injected Scriptからのメッセージのみ処理
    if (event.data.source !== 'x-bookmark-exporter') return;

    // Background Scriptにメッセージを転送
    chrome.runtime.sendMessage({
      type: event.data.type,
      data: event.data.data
    });
  });

  // Background Scriptからのメッセージを受信
  chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    // Injected Scriptにメッセージを転送
    window.postMessage({
      source: 'x-bookmark-exporter-content',
      type: request.type,
      data: request.data,
      bookmarks: request.bookmarks // 削除用のブックマークデータも転送
    }, '*');

    sendResponse({ success: true });
  });

  // ブックマークページでのみInjected Scriptを注入
  if (window.location.pathname === '/i/bookmarks') {
    injectScript();
  }

})();
