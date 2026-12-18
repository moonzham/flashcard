// ════════════════════════════════════════════════
// Google Identity Services (GIS) 초기화
// ════════════════════════════════════════════════
// google.accounts.id 단독 사용 (Drive 제거)
// id_token JWT 파싱 → user.sub은 user_id 컬럼 값, 데이터 접근은 Supabase 로그인 세션(JWT)+RLS로 보호

// Supabase는 id_token의 nonce와 요청의 nonce가 짝이 맞아야 한다.
// GIS에는 SHA-256(hex)한 값을, Supabase에는 원본 값을 넘긴다.
async function makeNonce() {
  const raw = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)) + Date.now();
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

async function initGIS() {
  let nonce = null;
  try { nonce = await makeNonce(); } catch (e) { console.warn('nonce 생성 실패, nonce 없이 진행', e); }
  google.accounts.id.initialize({
    client_id: CLIENT_ID,
    ...(nonce ? { nonce: nonce.hashed } : {}),
    callback: async (credResp) => {
      const payload = JSON.parse(atob(credResp.credential.split('.')[1]));
      state.user = { name: payload.name, email: payload.email, picture: payload.picture, sub: payload.sub };
      state._supaToken = credResp.credential;
      saveUserToStorage({ ...state.user, _token: credResp.credential });
      showLoading('로그인 중...');
      await sbSignInWithGoogle(credResp.credential, nonce && nonce.raw);   // 실패해도 anon 폴백
      showLoading('데이터 불러오는 중...');
      await loadAllData();
    },
    auto_select: true,
  });
  tryAutoLogin();
}

// 앱 시작 시 자동 로그인 시도
async function tryAutoLogin() {
  const saved = loadUserFromStorage();
  if (!saved) { showLoginScreen(); return; }
  state.user = { name: saved.name, email: saved.email, picture: saved.picture, sub: saved.sub };
  state._supaToken = saved._token;
  showLoading('로그인 중...');
  await loadAllData();
}

function signIn() {
  // FedCM에서는 One Tap 표시 여부를 확인할 수 없으므로 팝업만 요청한다.
  // 팝업이 숨겨지거나 취소되어도 로딩 오버레이가 화면을 막지 않는다.
  google.accounts.id.prompt();
}

function signOut() {
  sessionStorage.removeItem('fc_user');
  sbSignOut();
  Object.assign(state, { user: null, decks: [], cardProgress: {}, _supaToken: null });
  document.getElementById('tab-bar').style.display = 'none';
  showLoginScreen();
}
