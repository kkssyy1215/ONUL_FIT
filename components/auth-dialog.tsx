import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export type AuthMode = 'login' | 'signup';

export function AuthDialog({ mode, onModeChange }: { mode: AuthMode | null; onModeChange: (mode: AuthMode | null) => void }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const isSignUp = mode === 'signup';

  async function submit(event: { preventDefault: () => void }) {
    event.preventDefault();
    setIsSending(true);
    setError('');
    try {
      const response = await fetch('/api/account/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: mode, login, password }),
      });
      if (!response.ok) throw new Error((await response.json() as { message?: string }).message);
      // 이전 사용자의 화면 상태가 남지 않도록 처음부터 다시 불러옵니다.
      window.location.reload();
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : '연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
      setIsSending(false);
    }
  }

  return (
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open) { onModeChange(null); setError(''); setPassword(''); } }}>
      <DialogContent className="auth">
        <DialogTitle>{isSignUp ? '내 옷장 만들기' : '내 옷장 열기'}</DialogTitle>
        <DialogDescription>{isSignUp ? '등록한 옷과 사진은 나만 볼 수 있어요.' : '아이디와 비밀번호를 입력해 주세요.'}</DialogDescription>
        <form onSubmit={submit}>
          <label>아이디
            <Input name="username" value={login} onChange={(event) => setLogin(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} minLength={4} maxLength={20} required />
            {isSignUp && <small>영문 소문자, 숫자, 밑줄로 4~20자</small>}
          </label>
          <label>비밀번호
            <Input name="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isSignUp ? 'new-password' : 'current-password'} minLength={8} maxLength={128} required />
            {isSignUp && <small>8자 이상. 아직 비밀번호 찾기가 없으니 꼭 기억해 두세요.</small>}
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button className="primary" type="submit" disabled={isSending}>{isSending ? '확인하는 중' : isSignUp ? '가입하기' : '로그인'}</Button>
        </form>
        <p className="auth-switch">{isSignUp ? '이미 옷장이 있나요?' : '처음이신가요?'} <button type="button" onClick={() => { onModeChange(isSignUp ? 'login' : 'signup'); setError(''); }}>{isSignUp ? '로그인' : '가입하기'}</button></p>
      </DialogContent>
    </Dialog>
  );
}
