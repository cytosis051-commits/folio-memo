import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Loader2,
  Lock,
} from 'lucide-react';
import type { SyncSettings } from '../types/memo';
import { DEFAULT_FOLDER_ID, extractFolderId } from '../lib/settings';
import { gasVerifyAuth } from '../lib/gasApi';

interface LoginScreenProps {
  settings: SyncSettings;
  initialError?: string | null;
  onLoginSuccess: (verifiedSettings: SyncSettings) => void;
  onUseLocalMode: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  settings,
  initialError,
  onLoginSuccess,
  onUseLocalMode,
}) => {
  const [gasUrl, setGasUrl] = useState(settings.gasUrl);
  const [folderInput, setFolderInput] = useState(settings.folderId || DEFAULT_FOLDER_ID);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(!settings.gasUrl.trim());
  const [extractedNotice, setExtractedNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const handleFolderChange = (raw: string) => {
    const { id, extractedFromUrl } = extractFolderId(raw);
    if (extractedFromUrl) {
      setFolderInput(id);
      setExtractedNotice(`URLからフォルダID「${id}」を自動抽出しました`);
    } else {
      setFolderInput(raw);
      setExtractedNotice(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanGasUrl = gasUrl.trim();
    const cleanFolderId = extractFolderId(folderInput).id || DEFAULT_FOLDER_ID;
    const cleanPasscode = passcode.trim();

    if (!cleanGasUrl) {
      setShowAdvanced(true);
      setError('GAS WebアプリのURLを入力してください。');
      return;
    }

    if (!cleanPasscode) {
      setError('パスコードを入力してください。');
      return;
    }

    setIsSubmitting(true);
    try {
      const verified = await gasVerifyAuth({
        gasUrl: cleanGasUrl,
        folderId: cleanFolderId,
        passcode: cleanPasscode,
      });

      onLoginSuccess({
        ...settings,
        gasUrl: cleanGasUrl,
        folderId: verified.folderId,
        folderName: verified.folderName,
        passcode: cleanPasscode,
        useLocalMode: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ログインに失敗しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <img
            src="./icons/app-logo.png"
            alt="Folioアイコン"
            className="login-logo"
            width={52}
            height={52}
          />
          <h1 className="login-title">Folio</h1>
          <p className="login-subtitle">
            <FolderOpen size={14} />
            <span>{settings.folderName || '医学ノート'}</span>
          </p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {error && (
            <div id="login-error-banner" className="login-error" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="login-passcode-input">パスコード</label>
            <div className="password-input-wrap">
              <Lock size={16} className="password-leading-icon" aria-hidden="true" />
              <input
                id="login-passcode-input"
                type={showPasscode ? 'text' : 'password'}
                className="form-input form-input--with-icons"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="GASに設定したパスコードを入力"
                autoComplete="current-password"
                autoFocus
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
          </div>

          <button
            type="button"
            className="login-advanced-toggle"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
          >
            <span>接続先設定（GAS URL・フォルダID）</span>
            {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showAdvanced && (
            <div className="login-advanced-panel">
              <div className="form-field">
                <label htmlFor="login-gas-url">GAS WebアプリのURL</label>
                <input
                  id="login-gas-url"
                  type="url"
                  className="form-input"
                  value={gasUrl}
                  onChange={(e) => setGasUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <div className="form-field">
                <label htmlFor="login-folder-id">Google Drive フォルダID</label>
                <input
                  id="login-folder-id"
                  type="text"
                  className="form-input"
                  value={folderInput}
                  onChange={(e) => handleFolderChange(e.target.value)}
                  placeholder="フォルダID または DriveフォルダURL"
                  autoComplete="off"
                  spellCheck={false}
                />
                {extractedNotice && (
                  <span className="extracted-hint">
                    <CheckCircle2 size={14} />
                    {extractedNotice}
                  </span>
                )}
              </div>
            </div>
          )}

          <button
            id="login-submit-btn"
            type="submit"
            className="btn-primary login-submit-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="spin" />
                認証して同期中...
              </>
            ) : (
              'ログインして開く'
            )}
          </button>
        </form>

        <div className="login-footer">
          <button
            id="login-local-mode-btn"
            type="button"
            className="login-local-btn"
            onClick={onUseLocalMode}
          >
            <HardDrive size={14} />
            ローカル（オフライン）モードで使う
          </button>
        </div>
      </div>
    </div>
  );
};
