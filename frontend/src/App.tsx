import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  FilePlus2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Memo, SyncSettings, SyncState } from './types/memo';
import {
  collectTagCounts,
  searchMemos,
  type NoteImageAttachment,
} from './lib/notes';
import { isGasConfigured, loadSettings, needsLogin, saveSettings } from './lib/settings';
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
import { NoteEditor } from './components/NoteEditor';
import { SettingsModal } from './components/SettingsModal';
import { LoginScreen } from './components/LoginScreen';

type MobileView = 'list' | 'detail';

interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<SyncSettings>(() => loadSettings());
  const [loginError, setLoginError] = useState<string | null>(null);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const [mobileView, setMobileView] = useState<MobileView>('list');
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
    async (files: File[]): Promise<NoteImageAttachment[]> => {
      if (files.length === 0) return [];
      setIsUploadingImage(true);
      const uploadedList: NoteImageAttachment[] = [];

      try {
        for (const file of files) {
          const { stored, altText, uploadedToDrive } = await saveAndUploadImage(
            file,
            settingsRef.current
          );
          uploadedList.push({
            path: stored.path,
            alt: altText,
          });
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
            ? `写真を ${files.length} 件 Google Drive に保存しました`
            : `写真を ${files.length} 件 追加しました`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '写真の保存に失敗しました';
        if (isAuthError(err)) {
          handleAuthFailure(msg);
          return [];
        }
        showToast(msg, true);
      } finally {
        setIsUploadingImage(false);
      }

      return uploadedList;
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

  const searchResults = useMemo(
    () => searchMemos(memos, searchQuery, activeTag),
    [memos, searchQuery, activeTag]
  );

  const tagCounts = useMemo(() => collectTagCounts(memos), [memos]);

  const activeMemo = useMemo(
    () => memos.find((m) => m.id === selectedMemoId) ?? null,
    [memos, selectedMemoId]
  );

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

  const handleCreateMemo = useCallback(async () => {
    flushPendingLocalSave();
    const nowIso = new Date().toISOString();
    const newMemo: Memo = {
      id: createLocalMemoId(),
      isRemote: false,
      title: '',
      content: '',
      updatedAt: nowIso,
      dirty: true,
    };

    await saveMemoLocally(newMemo);
    setMemos((prev) => sortMemosDesc([newMemo, ...prev]));
    setSelectedMemoId(newMemo.id);
    setMobileView('detail');
  }, [flushPendingLocalSave]);

  const handleSelectMemo = useCallback(
    (id: string) => {
      flushPendingLocalSave();
      setSelectedMemoId(id);
      setMobileView('detail');
    },
    [flushPendingLocalSave]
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
        tagCounts={tagCounts}
        isGasEnabled={gasEnabled}
        folderName={settings.folderName}
        syncState={syncState}
        searchInputRef={searchInputRef}
        onSearchChange={setSearchQuery}
        onSelectTag={setActiveTag}
        onSelectMemo={handleSelectMemo}
        onCreateMemo={() => void handleCreateMemo()}
        onDeleteMemo={(memo) => void handleDeleteMemo(memo)}
        onManualSync={() => runFullSync(settings, false)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLogout={handleLogout}
      />

      <main className="workspace" aria-label="メモ">
        {!isLoaded ? (
          <div className="empty-workspace">
            <p>メモを読み込んでいます...</p>
          </div>
        ) : !activeMemo ? (
          <div className="empty-workspace">
            <FilePlus2 size={36} strokeWidth={1.5} />
            <h2>メモを選択または作成</h2>
            <p>左の一覧からメモを選ぶか、新しいメモを作成してください。</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCreateMemo()}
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
                  メモ
                </button>
              </div>

              <div className="workspace-topbar-right">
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

            <NoteEditor
              memo={activeMemo}
              settings={settings}
              isUploadingImage={isUploadingImage}
              onTitleChange={(nextTitle) => handleUpdateActiveMemo({ title: nextTitle })}
              onContentChange={(nextContent) => handleUpdateActiveMemo({ content: nextContent })}
              onUploadImages={handleUploadImages}
            />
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
