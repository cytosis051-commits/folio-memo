import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SyncSettings } from '../types/memo';
import { DEFAULT_FOLDER_ID, extractFolderId, isGasConfigured } from '../lib/settings';
import { gasVerifyAuth } from '../lib/gasApi';

interface SettingsModalProps {
  isOpen: boolean;
  settings: SyncSettings;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  onClose: () => void;
  onSave: (nextSettings: SyncSettings, triggerSync: boolean) => void;
  onLogout: () => void;
  onOpenLoginScreen: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  isSyncing,
  lastSyncedAt,
  onClose,
  onSave,
  onLogout,
  onOpenLoginScreen,
}) => {
  const [gasUrl, setGasUrl] = useState(settings.gasUrl);
  const [folderInput, setFolderInput] = useState(settings.folderId || DEFAULT_FOLDER_ID);
  const [passcode, setPasscode] = useState(settings.passcode);
  const [showPasscode, setShowPasscode] = useState(false);
  const [extractedNotice, setExtractedNotice] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setGasUrl(settings.gasUrl);
      setFolderInput(settings.folderId || DEFAULT_FOLDER_ID);
      setPasscode(settings.passcode);
      setShowPasscode(false);
      setExtractedNotice(null);
      setVerifyError(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleFolderChange = (rawValue: string) => {
    const { id, extractedFromUrl } = extractFolderId(rawValue);
    if (extractedFromUrl) {
      setFolderInput(id);
      setExtractedNotice(`URLからフォルダID「${id}」を自動抽出しました`);
    } else {
      setFolderInput(rawValue);
      setExtractedNotice(null);
    }
  };

  const normalizedFolderId = extractFolderId(folderInput).id || DEFAULT_FOLDER_ID;
  const currentlyConnected = isGasConfigured(settings);
  const willConnectDrive = Boolean(gasUrl.trim() && normalizedFolderId && passcode.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyError(null);

    const cleanGasUrl = gasUrl.trim();
    const cleanPasscode = passcode.trim();

    if (cleanGasUrl && !cleanPasscode) {
      setVerifyError('GAS連携にはパスコードの入力が必要です。');
      return;
    }

    if (cleanGasUrl && cleanPasscode) {
      setIsVerifying(true);
      try {
        const verified = await gasVerifyAuth({
          gasUrl: cleanGasUrl,
          folderId: normalizedFolderId,
          passcode: cleanPasscode,
        });

        onSave(
          {
            ...settings,
            gasUrl: cleanGasUrl,
            folderId: verified.folderId,
            folderName: verified.folderName,
            passcode: cleanPasscode,
            useLocalMode: false,
          },
          true
        );
      } catch (err) {
        setVerifyError(err instanceof Error ? err.message : '接続・認証に失敗しました。');
      } finally {
        setIsVerifying(false);
      }
      return;
    }

    // GAS URL 空の場合はフォルダIDのみ保存してローカルモード
    onSave(
      {
        ...settings,
        gasUrl: '',
        folderId: normalizedFolderId,
        passcode: '',
        useLocalMode: true,
      },
      false
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <header className="modal-header">
          <h2 id="settings-modal-title">
            <FolderOpen size={18} />
            Google Drive 連携・ログイン設定
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="設定を閉じる"
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div
              className={`status-banner ${
                willConnectDrive ? 'status-banner--connected' : ''
              }`}
            >
              {willConnectDrive ? (
                <Cloud size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <HardDrive size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div>
                <strong>
                  {willConnectDrive
                    ? `Google Drive 連携（${settings.folderName || '医学ノート'}）`
                    : 'ローカル（オフライン）モード'}
                </strong>
                <div>
                  {willConnectDrive
                    ? '指定フォルダ直下の .md と images/ サブフォルダをパスコード認証付きで自動同期します。'
                    : 'GAS URL とパスコードを設定すると Google Drive 同期とログイン保護が有効になります。'}
                </div>
                {lastSyncedAt && currentlyConnected && (
                  <div style={{ marginTop: 4, fontSize: 11.5, opacity: 0.85 }}>
                    最終同期: {new Date(lastSyncedAt).toLocaleString('ja-JP')}
                  </div>
                )}
              </div>
            </div>

            {verifyError && (
              <div className="login-error" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{verifyError}</span>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="settings-gas-url">GAS WebアプリのURL</label>
              <input
                id="settings-gas-url"
                type="url"
                className="form-input"
                value={gasUrl}
                onChange={(e) => setGasUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                autoComplete="off"
                spellCheck={false}
              />
              <p className="form-help">
                <code>gas/Code.gs</code> をウェブアプリとしてデプロイした実行URLを貼り付けます。
              </p>
            </div>

            <div className="form-field">
              <label htmlFor="settings-folder-id">Google Drive フォルダID（URL貼付も可）</label>
              <input
                id="settings-folder-id"
                type="text"
                className="form-input"
                value={folderInput}
                onChange={(e) => handleFolderChange(e.target.value)}
                placeholder="例: 19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb"
                autoComplete="off"
                spellCheck={false}
              />
              {extractedNotice ? (
                <span id="folder-extracted-notice" className="extracted-hint">
                  <CheckCircle2 size={14} />
                  {extractedNotice}
                </span>
              ) : (
                <p className="form-help">
                  デフォルトは「医学ノート」フォルダ（<code>19Wc9o0BDu6ugqzVF-jhgEU8l3BoUOZfb</code>）です。URL貼付で自動抽出されます。
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="settings-passcode">ログイン用パスコード（APP_PASSCODE）</label>
              <div className="password-input-wrap">
                <Lock size={16} className="password-leading-icon" aria-hidden="true" />
                <input
                  id="settings-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  className="form-input form-input--with-icons"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="GASのスクリプトプロパティ APP_PASSCODE の値"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label={showPasscode ? 'パスコードを隠す' : 'パスコードを表示'}
                >
                  {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="form-help">
                保存時に GAS 側で認証チェックを行います。ログアウトするまでこの端末に保持されます。
              </p>
            </div>
          </div>

          <footer className="modal-footer">
            <div style={{ display: 'flex', gap: 6 }}>
              {currentlyConnected ? (
                <button
                  id="settings-logout-btn"
                  type="button"
                  className="btn-secondary btn-secondary--danger"
                  onClick={onLogout}
                >
                  <LogOut size={14} />
                  ログアウト
                </button>
              ) : (
                <button
                  id="settings-open-login-btn"
                  type="button"
                  className="btn-secondary"
                  onClick={onOpenLoginScreen}
                >
                  <Lock size={14} />
                  ログイン画面へ
                </button>
              )}
            </div>

            <div className="modal-footer-right">
              <button type="button" className="btn-secondary" onClick={onClose}>
                キャンセル
              </button>
              <button
                id="settings-save-btn"
                type="submit"
                className="btn-primary"
                disabled={isSyncing || isVerifying}
              >
                {isVerifying ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    認証中...
                  </>
                ) : willConnectDrive ? (
                  <>
                    <RefreshCw size={15} className={isSyncing ? 'spin' : ''} />
                    認証して同期
                  </>
                ) : (
                  '設定を保存'
                )}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
};
