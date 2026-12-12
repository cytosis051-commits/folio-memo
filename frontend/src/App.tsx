import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Columns2,
  Eye,
  FilePlus2,
  PenLine,
  RefreshCw,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type { Memo, SyncSettings, SyncState } from './types/memo';
import {
  collectTagCounts,
  findBacklinks,
  searchMemos,
} from './lib/markdown';
import {
  applyFolderToContent,
  buildFolderTree,
  extractFolderFromContent,
  normalizeFolderPath,
  stripFolderFrontmatter,
  UNFILED_FOLDER_KEY,
} from './lib/folders';
import {
  isGasConfigured,
  loadCustomFolders,
  loadSettings,
  needsLogin,
  saveCustomFolders,
  saveSettings,
} from './lib/settings';
import { isAuthError } from './lib/gasApi';
import { saveAndUploadImage } from './lib/images';
import {
  createLocalMemoId,
  loadInitialMemos,
  performFullSync,
  removeMemo,
  saveMemoLocally,
  syncSingleMemoToDrive,
} from './lib/sync';
import { sortMemosDesc } from './lib/db';
import { Sidebar } from './components/Sidebar';
import { EditorPane, type WikiLinkCandidate } from './components/EditorPane';
import { PreviewPane } from './components/PreviewPane';
import { SettingsModal } from './components/SettingsModal';
import { LoginScreen } from './components/LoginScreen';

type DesktopLayout = 'split' | 'edit' | 'preview';
type MobileDetailMode = 'preview' | 'edit';
type MobileView = 'list' | 'detail';

interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<SyncSettings>(() => loadSettings());
  const [customFolders, setCustomFolders] = useState<string[]>(() => loadCustomFolders());
  const [loginError, setLoginError] = useState<string | null>(null);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);

  const [desktopLayout, setDesktopLayout] = useState<DesktopLayout>('split');
  const [mobileView, setMobileView] = useState<MobileView>('list');
  const [mobileDetailMode, setMobileDetailMode] = useState<MobileDetailMode>('preview');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [manualLoginOpen, setManualLoginOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('login') === '1' && !isGasConfigured(loadSettings());
  });
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const gasEnabled = isGasConfigured(settings);
  const showLoginScreen = manualLoginOpen || needsLogin(settings);

  const [syncState, setSyncState] = useState<SyncState>(() => ({
    status: gasEnabled ? 'idle' : 'local',
    message: gasEnabled ? '同期準備完了' : 'ローカル保存',
    lastSyncedAt: null,
  }));

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);
  const remoteSyncTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingLocalSaveRef = useRef<Memo | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const memosRef = useRef(memos);
  memosRef.current = memos;

  const showToast = useCallback((text: string, isError = false) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, isError });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, isError ? 4500 : 2800);
  }, []);

  const flushPendingLocalSave = useCallback(() => {
    if (localSaveTimerRef.current) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (pendingLocalSaveRef.current) {
      const toFlush = pendingLocalSaveRef.current;
      pendingLocalSaveRef.current = null;
      void saveMemoLocally(toFlush);
    }
  }, []);

  const handleAuthFailure = useCallback(
    (message: string) => {
      flushPendingLocalSave();
      setSettings((prev) =>
        saveSettings({
          ...prev,
          passcode: '',
          useLocalMode: false,
        })
      );
      setIsSettingsOpen(false);
      setLoginError(message);
    },
    [flushPendingLocalSave]
  );

  const handleLogout = useCallback(() => {
    flushPendingLocalSave();
    setIsSettingsOpen(false);
    setLoginError(null);
    setSettings((prev) =>
      saveSettings({
        ...prev,
        passcode: '',
        useLocalMode: false,
      })
    );
    showToast('ログアウトしました');
  }, [flushPendingLocalSave, showToast]);

  // 画面幅監視（PC / iPhone）
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onPageHide = () => flushPendingLocalSave();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushPendingLocalSave();
    };
  }, [flushPendingLocalSave]);

  const runFullSync = useCallback(
    async (targetSettings: SyncSettings, silent = false) => {
      if (!isGasConfigured(targetSettings)) {
        setSyncState((prev) => ({
          ...prev,
          status: 'local',
          message: 'ローカル保存',
        }));
        if (!silent) {
          showToast('ローカルモードで動作中です（設定からGoogle Driveを連携できます）');
        }
        return;
      }

      setSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        message: 'Driveと同期中...',
      }));

      try {
        const {
          memos: syncedMemos,
          folderName,
          idRemap,
          syncedAt,
        } = await performFullSync(targetSettings);

        if (folderName && folderName !== targetSettings.folderName) {
          setSettings((prev) => saveSettings({ ...prev, folderName }));
        }

        setMemos(syncedMemos);
        setSelectedMemoId((prevId) => {
          if (prevId && idRemap.has(prevId)) {
            return idRemap.get(prevId) ?? prevId;
          }
          if (prevId && syncedMemos.some((m) => m.id === prevId)) {
            return prevId;
          }
          return syncedMemos[0]?.id ?? null;
        });
        setSyncState({
          status: 'synced',
          message: 'Drive同期済み',
          lastSyncedAt: syncedAt,
        });
        if (!silent) {
          showToast(
            `${folderName || targetSettings.folderName || 'Google Drive'} と同期しました（${
              syncedMemos.length
            }件）`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '同期に失敗しました';
        if (isAuthError(err)) {
          handleAuthFailure(msg);
          return;
        }
        setSyncState((prev) => ({
          ...prev,
          status: 'error',
          message: '同期エラー',
        }));
        showToast(msg, true);
      }
    },
    [handleAuthFailure, showToast]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { memos: initialMemos, lastSyncedAt } = await loadInitialMemos();
      if (cancelled) return;

      setMemos(initialMemos);
      if (initialMemos.length > 0) {
        setSelectedMemoId(initialMemos[0].id);
      }
      setSyncState((prev) => ({
        ...prev,
        lastSyncedAt,
      }));
      setIsLoaded(true);

      if (isGasConfigured(settingsRef.current)) {
        runFullSync(settingsRef.current, true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [runFullSync]);

  const pushMemoToDrive = useCallback(
    async (memoSnapshot: Memo) => {
      const currentSettings = settingsRef.current;
      if (!isGasConfigured(currentSettings)) return;

      setSyncState((prev) => ({
        ...prev,
        status: 'syncing',
        message: 'Driveへ保存中...',
      }));

      try {
        const { saved, oldId } = await syncSingleMemoToDrive(memoSnapshot, currentSettings);

        setMemos((prev) => {
          const updated = prev.map((m) => {
            if (m.id !== oldId && m.id !== saved.id) return m;
            if (m.updatedAt !== memoSnapshot.updatedAt) {
              return {
                ...m,
                id: saved.id,
                isRemote: true,
              };
            }
            return saved;
          });
          return sortMemosDesc(updated);
        });

        setSelectedMemoId((prevId) => (prevId === oldId ? saved.id : prevId));
        setSyncState({
          status: 'synced',
          message: 'Drive保存済み',
          lastSyncedAt: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Driveへの保存に失敗しました';
        if (isAuthError(err)) {
          handleAuthFailure(msg);
          return;
        }
        setSyncState((prev) => ({
          ...prev,
          status: 'error',
          message: '未同期（エラー）',
        }));
        showToast(msg, true);
      }
    },
    [handleAuthFailure, showToast]
  );

  const handleUploadImages = useCallback(
    async (files: File[]): Promise<string[]> => {
      if (files.length === 0) return [];
      setIsUploadingImage(true);
      const snippets: string[] = [];

      try {
        for (const file of files) {
          const { stored, altText, uploadedToDrive } = await saveAndUploadImage(
            file,
            settingsRef.current
          );
          snippets.push(`![${altText}](${stored.path})`);
          if (uploadedToDrive) {
            setSyncState((prev) => ({
              ...prev,
              status: 'synced',
              message: 'Drive保存済み',
              lastSyncedAt: new Date().toISOString(),
            }));
          }
        }

        const driveActive = isGasConfigured(settingsRef.current);
        showToast(
          driveActive
            ? `画像を ${files.length} 件 Google Drive (images/) に保存しました`
            : `画像を ${files.length} 件 ローカルキャッシュへ挿入しました`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '画像の保存に失敗しました';
        if (isAuthError(err)) {
          handleAuthFailure(msg);
          return [];
        }
        showToast(msg, true);
      } finally {
        setIsUploadingImage(false);
      }

      return snippets;
    },
    [handleAuthFailure, showToast]
  );

  // キーボードショートカット
  useEffect(() => {
    if (showLoginScreen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isMobile) setMobileView('list');
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      if (e.key === '/' && !isEditingField && !isSettingsOpen) {
        e.preventDefault();
        if (isMobile) setMobileView('list');
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const active = memosRef.current.find((m) => m.id === selectedMemoId);
        if (active) {
          void saveMemoLocally(active);
          if (isGasConfigured(settingsRef.current)) {
            void pushMemoToDrive(active);
          } else {
            showToast('ローカルに保存しました');
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobile, isSettingsOpen, pushMemoToDrive, selectedMemoId, showLoginScreen, showToast]);

  // 階層フォルダ・検索・タグ・リンク候補の派生データ
  const { tree: folderTree, allFolderPaths, unfiledCount } = useMemo(
    () => buildFolderTree(memos, customFolders),
    [memos, customFolders]
  );

  const searchResults = useMemo(
    () => searchMemos(memos, searchQuery, activeTag, activeFolder),
    [memos, searchQuery, activeTag, activeFolder]
  );

  const tagCounts = useMemo(() => collectTagCounts(memos), [memos]);

  const existingTitlesLower = useMemo(
    () => new Set(memos.map((m) => m.title.trim().toLowerCase()).filter(Boolean)),
    [memos]
  );

  const linkCandidates = useMemo<WikiLinkCandidate[]>(
    () =>
      memos.map((m) => ({
        id: m.id,
        title: m.title,
        folder: extractFolderFromContent(m.content),
      })),
    [memos]
  );

  const activeMemo = useMemo(
    () => memos.find((m) => m.id === selectedMemoId) ?? null,
    [memos, selectedMemoId]
  );

  const activeMemoFolder = useMemo(
    () => (activeMemo ? extractFolderFromContent(activeMemo.content) : ''),
    [activeMemo]
  );

  const activeMemoBody = useMemo(
    () => (activeMemo ? stripFolderFrontmatter(activeMemo.content) : ''),
    [activeMemo]
  );

  const backlinks = useMemo(
    () => (activeMemo ? findBacklinks(memos, activeMemo) : []),
    [memos, activeMemo]
  );

  const handleAddCustomFolder = useCallback((rawPath: string) => {
    const normalized = normalizeFolderPath(rawPath);
    if (!normalized) return;
    setCustomFolders((prev) => {
      if (prev.includes(normalized)) return prev;
      const next = [...prev, normalized].sort((a, b) => a.localeCompare(b, 'ja'));
      saveCustomFolders(next);
      return next;
    });
  }, []);

  const handleUpdateActiveMemo = useCallback(
    (patch: Partial<Pick<Memo, 'title' | 'content'>>) => {
      if (!selectedMemoId) return;

      const existing = memosRef.current.find((m) => m.id === selectedMemoId);
      if (!existing) return;

      const updatedMemo: Memo = {
        ...existing,
        ...patch,
        updatedAt: new Date().toISOString(),
        dirty: true,
      };

      const nextMemos = sortMemosDesc(
        memosRef.current.map((m) => (m.id === selectedMemoId ? updatedMemo : m))
      );
      memosRef.current = nextMemos;
      setMemos(nextMemos);

      if (localSaveTimerRef.current) {
        window.clearTimeout(localSaveTimerRef.current);
      }
      if (remoteSyncTimerRef.current) {
        window.clearTimeout(remoteSyncTimerRef.current);
      }

      pendingLocalSaveRef.current = updatedMemo;
      localSaveTimerRef.current = window.setTimeout(() => {
        localSaveTimerRef.current = null;
        pendingLocalSaveRef.current = null;
        void saveMemoLocally(updatedMemo);
      }, 200);

      if (isGasConfigured(settingsRef.current)) {
        remoteSyncTimerRef.current = window.setTimeout(() => {
          remoteSyncTimerRef.current = null;
          void pushMemoToDrive(updatedMemo);
        }, 1200);
      }
    },
    [pushMemoToDrive, selectedMemoId]
  );

  const handleActiveBodyChange = useCallback(
    (nextBody: string) => {
      const nextContent = applyFolderToContent(nextBody, activeMemoFolder);
      handleUpdateActiveMemo({ content: nextContent });
    },
    [activeMemoFolder, handleUpdateActiveMemo]
  );

  const handleActiveFolderChange = useCallback(
    (nextFolderRaw: string) => {
      if (!activeMemo) return;
      const normalized = normalizeFolderPath(nextFolderRaw);
      if (normalized) {
        handleAddCustomFolder(normalized);
      }
      const nextContent = applyFolderToContent(activeMemo.content, normalized);
      handleUpdateActiveMemo({ content: nextContent });
      showToast(normalized ? `階層を「${normalized}」へ移動しました` : '未分類へ移動しました');
    },
    [activeMemo, handleAddCustomFolder, handleUpdateActiveMemo, showToast]
  );

  const handleCreateMemo = useCallback(
    async (initialTitle = '', initialBody = '', explicitFolder?: string) => {
      flushPendingLocalSave();
      const targetFolder =
        explicitFolder !== undefined
          ? normalizeFolderPath(explicitFolder)
          : activeFolder && activeFolder !== UNFILED_FOLDER_KEY
            ? activeFolder
            : '';

      const initialContent = applyFolderToContent(initialBody, targetFolder);
      const nowIso = new Date().toISOString();
      const newMemo: Memo = {
        id: createLocalMemoId(),
        isRemote: false,
        title: initialTitle,
        content: initialContent,
        updatedAt: nowIso,
        dirty: true,
      };

      await saveMemoLocally(newMemo);
      setMemos((prev) => sortMemosDesc([newMemo, ...prev]));
      setSelectedMemoId(newMemo.id);
      setMobileView('detail');
      setMobileDetailMode('edit');

      if (desktopLayout === 'preview') {
        setDesktopLayout('split');
      }

      if (isGasConfigured(settingsRef.current) && initialTitle.trim()) {
        void pushMemoToDrive(newMemo);
      }
    },
    [activeFolder, desktopLayout, flushPendingLocalSave, pushMemoToDrive]
  );

  const handleSelectMemo = useCallback(
    (id: string) => {
      flushPendingLocalSave();
      setSelectedMemoId(id);
      setMobileView('detail');
      setMobileDetailMode('preview');
    },
    [flushPendingLocalSave]
  );

  const handleNavigateWikiLink = useCallback(
    async (targetTitle: string) => {
      flushPendingLocalSave();
      const clean = targetTitle.trim();
      if (!clean) return;

      const existing = memosRef.current.find(
        (m) => m.title.trim().toLowerCase() === clean.toLowerCase()
      );

      if (existing) {
        setSelectedMemoId(existing.id);
        setMobileView('detail');
        setMobileDetailMode('preview');
        return;
      }

      await handleCreateMemo(clean, `# ${clean}\n\n`, activeMemoFolder);
      showToast(`「${clean}」を新規作成しました`);
    },
    [activeMemoFolder, flushPendingLocalSave, handleCreateMemo, showToast]
  );

  const handleSelectTagFromPreview = useCallback(
    (tag: string) => {
      setActiveTag((prev) => (prev === tag ? null : tag));
      if (isMobile) {
        setMobileView('list');
      }
    },
    [isMobile]
  );

  const handleSelectFolderFromPreview = useCallback(
    (folder: string) => {
      setActiveFolder(folder);
      if (isMobile) {
        setMobileView('list');
      }
    },
    [isMobile]
  );

  // 即時削除（ゴミ箱ボタン・一覧でのメモ長押し共通）
  const handleDeleteMemo = useCallback(
    async (targetMemo: Memo) => {
      if (pendingLocalSaveRef.current?.id === targetMemo.id) {
        pendingLocalSaveRef.current = null;
        if (localSaveTimerRef.current) {
          window.clearTimeout(localSaveTimerRef.current);
          localSaveTimerRef.current = null;
        }
      }

      try {
        await removeMemo(targetMemo, settingsRef.current);
        const remaining = memosRef.current.filter((m) => m.id !== targetMemo.id);
        memosRef.current = remaining;
        setMemos(remaining);
        setSelectedMemoId((prevId) => {
          if (prevId !== targetMemo.id) return prevId;
          return remaining[0]?.id ?? null;
        });
        if (isMobile && selectedMemoId === targetMemo.id) {
          setMobileView('list');
        }
        showToast(`「${targetMemo.title || '無題のメモ'}」を削除しました`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '削除に失敗しました';
        if (isAuthError(err)) {
          handleAuthFailure(msg);
          return;
        }
        showToast(msg, true);
      }
    },
    [handleAuthFailure, isMobile, selectedMemoId, showToast]
  );

  const handleSaveSettings = useCallback(
    async (nextSettings: SyncSettings, triggerSync: boolean) => {
      const saved = saveSettings(nextSettings);
      setSettings(saved);
      setLoginError(null);
      setIsSettingsOpen(false);

      if (triggerSync && isGasConfigured(saved)) {
        await runFullSync(saved, false);
      } else if (!isGasConfigured(saved)) {
        setSyncState((prev) => ({
          ...prev,
          status: 'local',
          message: 'ローカル保存',
        }));
        showToast('ローカル（オフライン）モードへ切り替えました');
      } else {
        showToast('設定を保存しました');
      }
    },
    [runFullSync, showToast]
  );

  const handleLoginSuccess = useCallback(
    async (verifiedSettings: SyncSettings) => {
      const saved = saveSettings(verifiedSettings);
      setSettings(saved);
      setLoginError(null);
      setManualLoginOpen(false);
      await runFullSync(saved, false);
    },
    [runFullSync]
  );

  const handleUseLocalFromLogin = useCallback(() => {
    setLoginError(null);
    setManualLoginOpen(false);
    setSettings((prev) =>
      saveSettings({
        ...prev,
        useLocalMode: true,
      })
    );
  }, []);

  const syncBadge = useMemo(() => {
    if (syncState.status === 'syncing') {
      return { className: 'sync-pill sync-pill--syncing', text: syncState.message };
    }
    if (syncState.status === 'error') {
      return { className: 'sync-pill sync-pill--error', text: syncState.message };
    }
    if (!gasEnabled) {
      return { className: 'sync-pill', text: 'ローカル保存済み' };
    }
    if (activeMemo?.dirty) {
      return { className: 'sync-pill sync-pill--dirty', text: '未同期の変更あり' };
    }
    return { className: 'sync-pill', text: 'Drive同期済み' };
  }, [activeMemo?.dirty, gasEnabled, syncState.message, syncState.status]);

  if (showLoginScreen) {
    return (
      <LoginScreen
        settings={settings}
        initialError={loginError}
        onLoginSuccess={handleLoginSuccess}
        onUseLocalMode={handleUseLocalFromLogin}
      />
    );
  }

  const showEditor = isMobile
    ? mobileDetailMode === 'edit'
    : desktopLayout === 'split' || desktopLayout === 'edit';
  const showPreview = isMobile
    ? mobileDetailMode === 'preview'
    : desktopLayout === 'split' || desktopLayout === 'preview';

  const shellClass = `app-shell ${
    mobileView === 'detail' ? 'app-shell--mobile-detail' : 'app-shell--mobile-list'
  }`;

  return (
    <div className={shellClass}>
      <Sidebar
        results={searchResults}
        totalCount={memos.length}
        selectedMemoId={selectedMemoId}
        searchQuery={searchQuery}
        activeTag={activeTag}
        activeFolder={activeFolder}
        folderTree={folderTree}
        unfiledCount={unfiledCount}
        tagCounts={tagCounts}
        isGasEnabled={gasEnabled}
        folderName={settings.folderName}
        syncState={syncState}
        searchInputRef={searchInputRef}
        onSearchChange={setSearchQuery}
        onSelectTag={setActiveTag}
        onSelectFolder={setActiveFolder}
        onAddCustomFolder={handleAddCustomFolder}
        onSelectMemo={handleSelectMemo}
        onCreateMemo={(folderPath) => void handleCreateMemo('', '', folderPath)}
        onDeleteMemo={(memo) => void handleDeleteMemo(memo)}
        onManualSync={() => runFullSync(settings, false)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLogout={handleLogout}
      />

      <main className="workspace" aria-label="メモ編集とプレビュー">
        {!isLoaded ? (
          <div className="empty-workspace">
            <p>メモを読み込んでいます...</p>
          </div>
        ) : !activeMemo ? (
          <div className="empty-workspace">
            <FilePlus2 size={36} strokeWidth={1.5} />
            <h2>メモを選択または作成</h2>
            <p>
              左の一覧からメモを選ぶか、新しいMarkdownメモを作成してください。
              <code>[[</code> と入力すると既存メモへのリンク候補が表示されます。
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCreateMemo('', '')}
            >
              新しいメモを作成
            </button>
          </div>
        ) : (
          <>
            <header className="workspace-topbar">
              <div className="workspace-topbar-left">
                <button
                  id="mobile-back-btn"
                  type="button"
                  className="mobile-back-btn"
                  onClick={() => setMobileView('list')}
                  aria-label="メモ一覧に戻る"
                >
                  <ChevronLeft size={20} />
                  一覧
                </button>

                <input
                  id="memo-title-input"
                  type="text"
                  className="title-input desktop-title-input"
                  value={activeMemo.title}
                  onChange={(e) => handleUpdateActiveMemo({ title: e.target.value })}
                  placeholder="メモのタイトルを入力..."
                  aria-label="メモタイトル"
                />
              </div>

              <div className="workspace-topbar-right">
                {/* iPhone幅: 「閲覧 / 編集」切替トグル */}
                <div
                  className="segmented mobile-mode-toggle"
                  role="tablist"
                  aria-label="表示モード切替"
                >
                  <button
                    id="mobile-mode-preview"
                    type="button"
                    role="tab"
                    aria-selected={mobileDetailMode === 'preview'}
                    className={`segmented-btn ${
                      mobileDetailMode === 'preview' ? 'segmented-btn--active' : ''
                    }`}
                    onClick={() => setMobileDetailMode('preview')}
                  >
                    <Eye size={14} />
                    閲覧
                  </button>
                  <button
                    id="mobile-mode-edit"
                    type="button"
                    role="tab"
                    aria-selected={mobileDetailMode === 'edit'}
                    className={`segmented-btn ${
                      mobileDetailMode === 'edit' ? 'segmented-btn--active' : ''
                    }`}
                    onClick={() => setMobileDetailMode('edit')}
                  >
                    <PenLine size={14} />
                    編集
                  </button>
                </div>

                {/* PC幅: 「分割 / 編集 / 閲覧」切替 */}
                <div
                  className="segmented desktop-split-toggle"
                  role="tablist"
                  aria-label="レイアウト切替"
                >
                  <button
                    id="layout-split-btn"
                    type="button"
                    role="tab"
                    aria-selected={desktopLayout === 'split'}
                    className={`segmented-btn ${
                      desktopLayout === 'split' ? 'segmented-btn--active' : ''
                    }`}
                    onClick={() => setDesktopLayout('split')}
                    title="左右分割表示"
                  >
                    <Columns2 size={14} />
                    分割
                  </button>
                  <button
                    id="layout-edit-btn"
                    type="button"
                    role="tab"
                    aria-selected={desktopLayout === 'edit'}
                    className={`segmented-btn ${
                      desktopLayout === 'edit' ? 'segmented-btn--active' : ''
                    }`}
                    onClick={() => setDesktopLayout('edit')}
                    title="編集のみ"
                  >
                    <PenLine size={14} />
                    編集
                  </button>
                  <button
                    id="layout-preview-btn"
                    type="button"
                    role="tab"
                    aria-selected={desktopLayout === 'preview'}
                    className={`segmented-btn ${
                      desktopLayout === 'preview' ? 'segmented-btn--active' : ''
                    }`}
                    onClick={() => setDesktopLayout('preview')}
                    title="プレビューのみ"
                  >
                    <Eye size={14} />
                    閲覧
                  </button>
                </div>

                <span className={syncBadge.className} title={syncBadge.text}>
                  {syncState.status === 'syncing' ? (
                    <RefreshCw size={12} className="spin" />
                  ) : syncState.status === 'error' ? (
                    <AlertCircle size={12} />
                  ) : (
                    <Check size={12} />
                  )}
                  <span className="sync-pill-text">{syncBadge.text}</span>
                </span>

                {/* ゴミ箱1タップで即時削除 */}
                <button
                  id="delete-memo-btn"
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => void handleDeleteMemo(activeMemo)}
                  title="このメモを削除"
                  aria-label="このメモを削除"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </header>

            <div className="panes">
              {showEditor && (
                <EditorPane
                  memoId={activeMemo.id}
                  title={activeMemo.title}
                  body={activeMemoBody}
                  folder={activeMemoFolder}
                  allFolderPaths={allFolderPaths}
                  linkCandidates={linkCandidates}
                  withDivider={!isMobile && desktopLayout === 'split'}
                  isUploadingImage={isUploadingImage}
                  onTitleChange={(nextTitle) => handleUpdateActiveMemo({ title: nextTitle })}
                  onBodyChange={handleActiveBodyChange}
                  onFolderChange={handleActiveFolderChange}
                  onUploadImages={handleUploadImages}
                />
              )}

              {showPreview && (
                <PreviewPane
                  memo={activeMemo}
                  settings={settings}
                  existingTitlesLower={existingTitlesLower}
                  backlinks={backlinks}
                  onNavigateWikiLink={handleNavigateWikiLink}
                  onSelectTag={handleSelectTagFromPreview}
                  onSelectFolder={handleSelectFolderFromPreview}
                  onSelectBacklink={handleSelectMemo}
                />
              )}
            </div>
          </>
        )}
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        isSyncing={syncState.status === 'syncing'}
        lastSyncedAt={syncState.lastSyncedAt}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSaveSettings}
        onLogout={handleLogout}
        onOpenLoginScreen={() => {
          setIsSettingsOpen(false);
          setLoginError(null);
          setManualLoginOpen(true);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`toast ${toast.isError ? 'toast--error' : ''}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default App;
