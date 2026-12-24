/**
 * Japanese catalog for the Electron MAIN process chrome (tray, menu, thumbar,
 * updater notifications, About dialog). Typed against `MainCatalog` — a missing
 * or extra key versus `en.ts` does not compile.
 *
 * Language decisions (flagged for review):
 * - Polite desktop wording mirroring the ja ui bundle (設定 = settings, 更新を確認
 *   = check for updates, 再生/一時停止 transport pair).
 * - Media convention: 早戻し/早送り for Rewind/Fast Forward (Jellyfin-ja style),
 *   thumbar uses the compact 5秒戻す/5秒進める form.
 * - Brand kept verbatim: 'Phlix' (tray.tooltip — brand-only since
 *   M-WINDOWS-02 retired the client-as-server misname) and 'Phlix for
 *   Windows' (about.message); the server product name survives only where it
 *   actually names the server (boot.tooOldDetail).
 *   '{version}' placeholders untouched; the About \n\n structure is preserved.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { MainCatalog } from '../index';

export const ja = {
  tray: {
    show: 'Phlix を表示',
    playPause: '再生/一時停止',
    stop: '停止',
    minimizeToTray: 'トレイに最小化',
    quit: '終了',
    tooltip: 'Phlix',
    tooltipPlaying: 'Phlix — 再生中'
  },
  menu: {
    file: 'ファイル',
    settings: '設定',
    playback: '再生',
    playPause: '再生/一時停止',
    stop: '停止',
    rewind: '5秒戻す',
    fastForward: '5秒進める',
    fullscreen: '全画面',
    view: '表示',
    help: 'ヘルプ',
    about: 'Phlix について',
    checkForUpdates: '更新を確認',
    installUpdate: 'Phlix {version} をインストールして再起動',
    notifications: '通知',
    keyboardShortcutsHint: 'ショートカット: Space・←・→ (プレイヤー以外で有効)'
  },
  thumbar: {
    previous: '5秒戻す',
    play: '再生',
    pause: '一時停止',
    next: '5秒進める'
  },
  updater: {
    availableTitle: '更新があります',
    availableBody: 'Phlix {version} が利用可能です。クリックしてダウンロード。',
    availableDialogBody: 'Phlix {version} が利用可能です。',
    downloadButton: 'ダウンロード',
    laterButton: '後で',
    notAvailableTitle: '最新版を使用しています',
    notAvailableBody: 'Phlix {version} はすでに最新バージョンです。',
    checkFailedTitle: '更新の確認に失敗しました',
    checkFailedBody: '現在、Phlix は更新を確認できませんでした。しばらくしてからもう一度お試しください。',
    storeManagedTitle: '更新は Microsoft Store が管理します',
    storeManagedBody: 'Phlix は Microsoft Store からインストールされたため、更新は Store が自動的に配信します。更新を確認するには Store アプリを開いてください。',
    readyTitle: '更新の準備完了',
    readyBody: 'Phlix {version} のダウンロードが完了しました。再起動して適用してください。'
  },
  about: {
    title: 'Phlix について',
    message: 'Phlix for Windows',
    detail: 'バージョン {version}\n\nPhlix サーバーのための無料メディアクライアントです。'
  },
  boot: {
    tooOldTitle: 'サーバーのバージョンが古すぎます',
    tooOldMessage: 'このアプリが接続した Phlix サーバーは、このバージョンの Phlix for Windows には古すぎます。',
    tooOldDetail: 'サーバーのバージョン: {serverVersion}\n必要とされる最低バージョン: {minimumVersion}\n\nサーバーの管理者に Phlix Media Server の更新を依頼してください。更新後、アプリは次のチェックで自動的に検知します。再起動は不要です。',
    unknownVersion: '不明'
  },
  deeplink: {
    failedTitle: 'リンクを開けませんでした',
    failedMessage: 'Phlix は開けなかったリンクを受け取りました。入手元を確認してから再試行してください。',
    confirmTitle: 'このリンクを開きますか？',
    confirmMessage: 'この Phlix リンクを開きますか？',
    confirmAccept: 'リンクを開く',
    confirmReject: 'キャンセル'
  },
  crash: {
    title: '問題が発生しました',
    message: 'Phlix ウィンドウの応答が停止しました。再読み込みするとセッションに復帰できます。',
    reload: 'ウィンドウを再読み込み',
    dismiss: '閉じる',
    stalledTitle: 'ウィンドウが応答していません',
    stalledBody: 'Phlix ウィンドウの応答が停止しました。回復しない場合、Phlix は再読み込みするかどうかを確認します。'
  },
  net: {
    tlsTitle: '接続を信頼できません',
    tlsBody: '{url} への安全な接続は、証明書の検証が失敗したため拒否されました。',
    loadTitle: 'ページを読み込めませんでした',
    loadBody: 'Phlix は {url} を読み込めませんでした。',
    hubTitle: 'このアドレスは Phlix Hub です',
    hubBody: 'デスクトップでのハブモードはまだ利用できません。代わりに Phlix サーバーのアドレスを入力してください。',
    downloadTitle: 'ダウンロードをブロックしました',
    downloadBody: '{url} からのダウンロードは、このアドレスがあなたのサーバーではないため中止されました。'
  },
  appError: {
    forbiddenTitle: 'アクセスが許可されていません',
    forbiddenDetail: 'このアドレスは Phlix アプリの範囲外です。',
    unavailableTitle: 'ページを利用できません',
    unavailableDetail: 'パッケージ化されたレンダラーがこのアドレスを返せませんでした。',
    unreadableTitle: 'レンダラーを読み取れません',
    unreadableDetail: 'Phlix はインストール済みのインターフェースファイルを読み取れませんでした。再読み込みで解決する場合があります。解決しない場合は再インストールしてください。',
    reloadLink: 'Phlix を再読み込み'
  },
  // S-win-022 (windows-027): foreign-document chrome label; {origin} stays
  // unlocalized (network evidence, never translated).
  chrome: {
    externalPage: 'Phlix — 外部ページ: {origin}'
  }
} satisfies MainCatalog;
