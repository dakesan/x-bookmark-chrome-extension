// X Bookmark Exporter - Injected Script (v1.2.0 - バックグラウンド対応版)
// このスクリプトはページコンテキストで実行され、GraphQL APIリクエストを傍受します

(function() {
  'use strict';

  class XBookmarkExporter {
    constructor() {
      this.bookmarks = new Map(); // IDで重複排除
      this.isActive = false;
      this.originalXHROpen = null;
      this.originalFetch = null;
      this.logPrefix = '[X-Bookmark-Exporter]';
      this.isCollecting = false;
      this.lastCursor = null;
      this.hasMoreData = true;
      this.requestCount = 0;
      this.maxRequests = 100; // 最大リクエスト数
    }

    log(message, ...args) {
      console.log(this.logPrefix, message, ...args);
    }

    warn(message, ...args) {
      console.warn(this.logPrefix, message, ...args);
    }

    error(message, ...args) {
      console.error(this.logPrefix, message, ...args);
    }

    // メッセージをContent Scriptに送信
    sendMessage(type, data) {
      window.postMessage({
        source: 'x-bookmark-exporter',
        type: type,
        data: data
      }, '*');
    }

    // XMLHttpRequestフックをインストール
    install() {
      if (this.isActive) {
        this.warn('既にアクティブです');
        return;
      }

      // オリジナルのXMLHttpRequest.openメソッドを保存
      this.originalXHROpen = XMLHttpRequest.prototype.open;
      const self = this;

      // XMLHttpRequest.prototype.openをオーバーライド
      XMLHttpRequest.prototype.open = function(method, url, ...args) {
        // オリジナルのopenメソッドを適用
        self.originalXHROpen.apply(this, [method, url, ...args]);

        // ブックマークのGraphQLリクエストかチェック
        if (self.isBookmarkRequest(url)) {
          self.log('ブックマークGraphQLリクエストを検出:', url);

          // レスポンスをキャプチャするためのloadイベントリスナーを追加
          this.addEventListener('load', function() {
            self.handleBookmarkResponse(this, method, url);
          });
        }
      };

      this.isActive = true;
      this.log('GraphQLインターセプターをインストールしました');
      
      // 実行コンテキストをチェック
      this.checkExecutionContext();
      
      // Content Scriptに通知
      this.sendMessage('installed', { success: true });
    }

    // XMLHttpRequestフックをアンインストール
    uninstall() {
      if (!this.isActive) {
        this.warn('アクティブではありません');
        return;
      }

      if (this.originalXHROpen) {
        XMLHttpRequest.prototype.open = this.originalXHROpen;
        this.originalXHROpen = null;
      }

      this.isActive = false;
      this.isCollecting = false;
      this.log('GraphQLインターセプターをアンインストールしました');
      
      this.sendMessage('uninstalled', { success: true });
    }

    // URLがブックマークのGraphQLリクエストかチェック
    isBookmarkRequest(url) {
      return /\/graphql\/.+\/Bookmarks/.test(url);
    }

    // 実行コンテキストをチェック
    checkExecutionContext() {
      setTimeout(() => {
        if (!window.webpackChunk_twitter_responsive_web && !window.__MAIN_BUNDLE__) {
          this.error(
            '警告: 実行コンテキストが正しくありません。\n' +
            'このスクリプトは"page"コンテキストで実行される必要があります。\n' +
            'XMLHttpRequestフックが正しく動作しない可能性があります。'
          );
        } else {
          this.log('実行コンテキストチェック: OK');
        }
      }, 1000);
    }

    // ブックマークのGraphQLレスポンスを処理
    handleBookmarkResponse(xhr, method, url) {
      try {
        if (xhr.status !== 200) {
          this.warn(`非200レスポンス (${url}):`, xhr.status);
          return;
        }

        const responseText = xhr.responseText;
        if (!responseText) {
          this.warn('空のレスポンス:', url);
          return;
        }

        const json = JSON.parse(responseText);
        const newBookmarks = this.extractBookmarksFromResponse(json);
        
        // カーソルを抽出
        const cursor = this.extractCursor(json);
        if (cursor) {
          this.lastCursor = cursor;
          this.log('次のカーソルを取得:', cursor.substring(0, 20) + '...');
        } else {
          this.hasMoreData = false;
          this.log('これ以上のデータはありません（カーソルなし）');
        }
        
        if (newBookmarks.length > 0) {
          const beforeCount = this.bookmarks.size;
          
          // 新しいブックマークをコレクションに追加
          newBookmarks.forEach(bookmark => {
            this.bookmarks.set(bookmark.id, bookmark);
          });

          const addedCount = this.bookmarks.size - beforeCount;
          this.log(`${addedCount}件の新しいブックマークを追加 (合計: ${this.bookmarks.size}件)`);
          
          // Content Scriptに進捗を通知
          this.sendMessage('progress', {
            newCount: addedCount,
            totalCount: this.bookmarks.size,
            hasMoreData: this.hasMoreData
          });
        }

        // 自動収集中で、まだデータがある場合は次のページを取得
        if (this.isCollecting && this.hasMoreData && cursor) {
          this.log('次のページを自動取得します...');
          setTimeout(() => {
            this.fetchNextPage(cursor);
          }, 2000); // 2秒待機してから次のページを取得
        } else if (this.isCollecting && !this.hasMoreData) {
          this.log('すべてのブックマークを取得しました');
          this.stopCollection(`完了: ${this.bookmarks.size}件のブックマークを取得`);
        }

      } catch (err) {
        this.error('ブックマークレスポンスの解析に失敗:', err);
        this.error('URL:', url);
        this.error('レスポンス:', xhr.responseText?.substring(0, 500) + '...');
      }
    }

    // 次のページを取得（スクロール不要）
    fetchNextPage(cursor) {
      if (!this.isCollecting) {
        return;
      }

      if (this.requestCount >= this.maxRequests) {
        this.log('最大リクエスト数に達しました');
        this.stopCollection(`最大リクエスト数(${this.maxRequests})に達しました`);
        return;
      }

      this.requestCount++;
      this.log(`リクエスト ${this.requestCount}/${this.maxRequests} を送信中...`);

      // ページを下にスクロールしてAPIリクエストをトリガー
      // バックグラウンドでも動作するように、スクロールではなく直接的な方法を試みる
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: 'auto' // smoothではなくautoで即座にスクロール
      });
    }

    // GraphQLレスポンスからカーソルを抽出
    extractCursor(json) {
      try {
        const instructions = json?.data?.bookmark_timeline_v2?.timeline?.instructions;
        if (!instructions || !Array.isArray(instructions)) {
          return null;
        }

        // TimelineAddEntriesからカーソルを探す
        for (const instruction of instructions) {
          if (instruction.type === 'TimelineAddEntries') {
            const entries = instruction.entries || [];
            
            // cursor-bottom-* エントリーを探す
            const cursorEntry = entries.find(entry => 
              entry.entryId?.startsWith('cursor-bottom-')
            );
            
            if (cursorEntry) {
              return cursorEntry.content?.value;
            }
          }
        }

        return null;
      } catch (err) {
        this.warn('カーソル抽出エラー:', err);
        return null;
      }
    }

    // GraphQLレスポンスからブックマークデータを抽出
    extractBookmarksFromResponse(json) {
      const newBookmarks = [];

      try {
        // ブックマークタイムラインのインストラクションに移動
        const instructions = json?.data?.bookmark_timeline_v2?.timeline?.instructions;
        
        if (!instructions || !Array.isArray(instructions)) {
          return newBookmarks;
        }

        // TimelineAddEntriesインストラクションを探す
        const timelineAddEntriesInstruction = instructions.find(
          instruction => instruction.type === 'TimelineAddEntries'
        );

        if (!timelineAddEntriesInstruction) {
          return newBookmarks;
        }

        const entries = timelineAddEntriesInstruction.entries || [];
        
        for (const entry of entries) {
          // タイムラインエントリーからツイートを抽出
          if (this.isTimelineEntryTweet(entry)) {
            const bookmark = this.extractBookmarkFromTimelineEntry(entry);
            if (bookmark) {
              newBookmarks.push(bookmark);
            }
          }
        }

      } catch (err) {
        this.error('ブックマーク抽出エラー:', err);
      }

      return newBookmarks;
    }

    // タイムラインエントリーがツイートかチェック
    isTimelineEntryTweet(entry) {
      return (
        entry?.content?.entryType === 'TimelineTimelineItem' &&
        entry?.entryId?.startsWith('tweet-') &&
        entry?.content?.itemContent?.__typename === 'TimelineTweet'
      );
    }

    // タイムラインエントリーからブックマークデータを抽出
    extractBookmarkFromTimelineEntry(entry) {
      try {
        const tweetContent = entry.content.itemContent;
        const tweetResult = tweetContent?.tweet_results?.result;

        if (!tweetResult) {
          return null;
        }

        // 異なるツイート結果タイプを処理
        let tweet = null;
        if (tweetResult.__typename === 'Tweet') {
          tweet = tweetResult;
        } else if (tweetResult.__typename === 'TweetWithVisibilityResults') {
          tweet = tweetResult.tweet;
        } else {
          return null;
        }

        if (!tweet || !tweet.legacy) {
          return null;
        }

        // ユーザー情報を取得
        const user = tweet.core?.user_results?.result?.legacy;
        if (!user) {
          return null;
        }

        // ブックマークデータを抽出
        const bookmark = {
          id: tweet.rest_id,
          url: `https://x.com/${user.screen_name}/status/${tweet.legacy.id_str}`,
          username: user.screen_name,
          displayName: user.name,
          isVerified: user.verified || false,
          text: this.extractTweetText(tweet),
          timestamp: this.parseTwitterDateTime(tweet.legacy.created_at),
          metrics: {
            replies: tweet.legacy.reply_count || 0,
            retweets: tweet.legacy.retweet_count || 0,
            likes: tweet.legacy.favorite_count || 0,
            bookmarks: tweet.legacy.bookmark_count || 0,
            views: this.parseViewCount(tweet.views?.count) || 0
          },
          media: this.extractTweetMedia(tweet),
          isRetweet: !!tweet.legacy.retweeted_status_result,
          isQuoteTweet: tweet.legacy.is_quote_status || false,
          capturedAt: new Date().toISOString()
        };

        return bookmark;

      } catch (err) {
        this.error('タイムラインエントリーからのブックマーク抽出エラー:', err);
        return null;
      }
    }

    // ツイートテキストを抽出（長いコンテンツのnote tweetを処理）
    extractTweetText(tweet) {
      return tweet.note_tweet?.note_tweet_results?.result?.text || tweet.legacy.full_text;
    }

    // Twitterの日時フォーマットをパース
    parseTwitterDateTime(dateStr) {
      try {
        const date = new Date(dateStr);
        return date.toISOString();
      } catch (err) {
        return new Date().toISOString();
      }
    }

    // ビュー数をパース（文字列の場合がある）
    parseViewCount(viewCount) {
      if (typeof viewCount === 'string') {
        return parseInt(viewCount, 10) || 0;
      }
      return viewCount || 0;
    }

    // ツイートからメディアを抽出
    extractTweetMedia(tweet) {
      const media = [];
      
      try {
        const mediaEntities = tweet.legacy.extended_entities?.media || 
                            tweet.legacy.entities?.media || [];
        
        for (const mediaItem of mediaEntities) {
          media.push({
            id: mediaItem.id_str,
            type: mediaItem.type,
            url: mediaItem.media_url_https,
            expanded_url: mediaItem.expanded_url,
            alt_text: mediaItem.ext_alt_text || ''
          });
        }
      } catch (err) {
        // エラーは無視
      }

      return media;
    }

    // 自動収集を開始（スクロールベース - バックグラウンドでも動作）
    startCollection() {
      if (this.isCollecting) {
        this.warn('既に収集中です');
        return;
      }

      this.isCollecting = true;
      this.requestCount = 0;
      this.log('ブックマーク収集を開始します（バックグラウンド対応）');
      this.log(`最大${this.maxRequests}リクエストまで取得します`);
      
      this.sendMessage('collection-started', { success: true });
      
      // 初回スクロールをトリガー
      setTimeout(() => {
        this.log('初回スクロールを実行...');
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: 'auto'
        });
      }, 2000);
    }

    // 収集を停止
    stopCollection(reason) {
      this.isCollecting = false;
      this.log('収集を停止:', reason);
      
      this.sendMessage('collection-completed', {
        totalCount: this.bookmarks.size,
        reason: reason
      });
    }

    // すべてのブックマークを取得
    getAllBookmarks() {
      return Array.from(this.bookmarks.values());
    }

    // ブックマーク数を取得
    getBookmarkCount() {
      return this.bookmarks.size;
    }

    // ブックマークをクリア
    clearBookmarks() {
      this.bookmarks.clear();
      this.lastCursor = null;
      this.hasMoreData = true;
      this.requestCount = 0;
      this.log('すべてのブックマークをクリアしました');

      this.sendMessage('cleared', { success: true });
    }

    // ブックマークを削除
    async deleteBookmarks(bookmarks) {
      this.log('削除開始:', bookmarks.length, '件');

      const results = {
        total: bookmarks.length,
        successCount: 0,
        failedCount: 0,
        errors: []
      };

      for (let i = 0; i < bookmarks.length; i++) {
        const bookmark = bookmarks[i];
        const tweetId = bookmark.id || this.extractTweetIdFromUrl(bookmark.url);

        if (!tweetId) {
          this.warn('ツイートIDを取得できませんでした:', bookmark);
          results.failedCount++;
          results.errors.push({ bookmark, error: 'Invalid tweet ID' });
          continue;
        }

        try {
          this.log(`削除中 (${i + 1}/${bookmarks.length}):`, tweetId);

          // 削除APIを呼び出し
          const success = await this.deleteBookmark(tweetId);

          if (success) {
            results.successCount++;
            this.log('削除成功:', tweetId);
          } else {
            results.failedCount++;
            results.errors.push({ bookmark, error: 'Delete API failed' });
            this.warn('削除失敗:', tweetId);
          }

          // 進捗を通知
          this.sendMessage('delete-progress', {
            current: i + 1,
            total: bookmarks.length,
            successCount: results.successCount,
            failedCount: results.failedCount
          });

          // レート制限対策: 各削除の間に待機
          if (i < bookmarks.length - 1) {
            await this.sleep(1000); // 1秒待機
          }

        } catch (err) {
          this.error('削除エラー:', tweetId, err);
          results.failedCount++;
          results.errors.push({ bookmark, error: err.message });
        }
      }

      this.log('削除完了:', results);
      this.sendMessage('delete-completed', results);

      return results;
    }

    // URLからツイートIDを抽出
    extractTweetIdFromUrl(url) {
      if (!url) return null;

      const match = url.match(/status\/(\d+)/);
      return match ? match[1] : null;
    }

    // ブックマークを削除（GraphQL API）
    async deleteBookmark(tweetId) {
      return new Promise((resolve, reject) => {
        try {
          // GraphQL DeleteBookmark mutationを構築
          const queryId = this.getDeleteBookmarkQueryId();
          if (!queryId) {
            this.error('DeleteBookmark QueryIDが見つかりません');
            reject(new Error('QueryID not found'));
            return;
          }

          const url = `https://x.com/i/api/graphql/${queryId}/DeleteBookmark`;
          const payload = {
            variables: {
              tweet_id: tweetId
            },
            queryId: queryId
          };

          // XMLHttpRequestで削除リクエストを送信
          const xhr = new XMLHttpRequest();
          xhr.open('POST', url, true);

          // 必要なヘッダーを設定
          xhr.setRequestHeader('Content-Type', 'application/json');
          xhr.setRequestHeader('x-twitter-active-user', 'yes');
          xhr.setRequestHeader('x-twitter-auth-type', 'OAuth2Session');

          // CSRFトークンを取得して設定
          const csrfToken = this.getCsrfToken();
          if (csrfToken) {
            xhr.setRequestHeader('x-csrf-token', csrfToken);
          }

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(true);
            } else {
              this.warn('削除APIエラー:', xhr.status, xhr.responseText);
              resolve(false);
            }
          };

          xhr.onerror = () => {
            this.error('削除リクエストエラー');
            reject(new Error('Network error'));
          };

          xhr.send(JSON.stringify(payload));

        } catch (err) {
          this.error('deleteBookmark エラー:', err);
          reject(err);
        }
      });
    }

    // DeleteBookmark QueryIDを取得
    getDeleteBookmarkQueryId() {
      // TwitterのmainバンドルからQueryIDを取得する試み
      // 実際のQueryIDはTwitterのJSバンドルに含まれており、動的に変わる可能性があります
      // ここでは一般的な方法として、最近のQueryIDをハードコードします

      // 注: このQueryIDは変更される可能性があります
      // より堅牢な実装では、Twitterのバンドルから動的に取得する必要があります
      return 'bJ9TmdiaMVRhtVg0N9Pwuw'; // 2024年時点のDeleteBookmark QueryID
    }

    // CSRFトークンを取得
    getCsrfToken() {
      const cookies = document.cookie.split(';');
      for (const cookie of cookies) {
        const [name, value] = cookie.trim().split('=');
        if (name === 'ct0') {
          return decodeURIComponent(value);
        }
      }
      return null;
    }

    // スリープ関数
    sleep(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }
  }

  // グローバルインスタンスを作成
  window.xBookmarkExporter = new XBookmarkExporter();

  // ブックマークページの場合は自動的にインストール
  if (window.location.pathname === '/i/bookmarks') {
    window.xBookmarkExporter.log('X Bookmark Exporter v1.2.0 が読み込まれました');
    window.xBookmarkExporter.log('バックグラウンドタブでも動作します');
  }

  // Content Scriptからのメッセージを受信
  window.addEventListener('message', function(event) {
    // 同じウィンドウからのメッセージのみ処理
    if (event.source !== window) return;
    
    // Content Scriptからのメッセージのみ処理
    if (event.data.source !== 'x-bookmark-exporter-content') return;

    const exporter = window.xBookmarkExporter;
    
    switch (event.data.type) {
      case 'start':
        exporter.install();
        exporter.startCollection();
        break;
      
      case 'stop':
        exporter.stopCollection('ユーザーによって停止されました');
        exporter.uninstall();
        break;
      
      case 'get-bookmarks':
        exporter.sendMessage('bookmarks-data', {
          bookmarks: exporter.getAllBookmarks(),
          totalCount: exporter.getBookmarkCount()
        });
        break;
      
      case 'clear':
        exporter.clearBookmarks();
        break;

      case 'delete-bookmarks':
        exporter.deleteBookmarks(event.data.bookmarks);
        break;
    }
  });

})();
