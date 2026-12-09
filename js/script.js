// POPRUN 스크립트

/* ------------------------------------------------------------
   Supabase 연결
   대시보드 → Project Settings → API 에서 복사해 넣으세요.
   - SUPABASE_URL      : Project URL (https://xxxx.supabase.co)
   - SUPABASE_ANON_KEY : publishable 키 또는 anon public 키 (공개돼도 되는 키)
   ※ service_role / secret 키는 절대 여기에 넣지 마세요. 모든 권한이 열려요.
------------------------------------------------------------ */
const SUPABASE_URL = 'https://umukgpbzpdubgqhihudo.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_O0wYPZzDp1brP7p3cwbPfg_eVf3hnZy';

// 주소 끝에 /rest/v1/ 이나 / 가 붙어 있어도 프로젝트 주소만 남김
const SB_BASE = SUPABASE_URL.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
const SUPABASE_READY = Boolean(SB_BASE && SUPABASE_ANON_KEY && window.supabase);
const sb = SUPABASE_READY ? window.supabase.createClient(SB_BASE, SUPABASE_ANON_KEY) : null;

/* ------------------------------------------------------------
   예비 팝업 데이터 (Supabase 연결 전, 또는 불러오기 실패 시 목록만 보여줌)
   연결되어 있으면 popups 테이블이 기준이에요.
------------------------------------------------------------ */
const FALLBACK_POPUPS = [
  { name: 'SNOWS', item: '홋카이도 겨울 시즌 디저트', place: '더현대 서울 B1',
    start: null, end: '2026-12-10', period: '~ 12.10', popular: 0 },
  { name: '뿔바투 쿠키 하우스', item: 'TXT 캐릭터 · 메종엠오 협업 쿠키', place: '신세계백화점 강남점 B1 특설 행사장',
    start: '2026-12-04', end: '2026-12-13', period: '12.04 – 12.13', popular: 0 },
  { name: '타워아이스크림', item: '아이스크림 팝업', place: '롯데월드타워',
    start: null, end: '2026-12-19', period: '~ 12.19', popular: 0 },
  { name: '베즐리 크리스마스 팝업', item: '케이크 · 크로넛 · 컵케이크 · 쿠키 신제품 12종', place: '더현대 서울 5F 사운즈 포레스트',
    start: null, end: '2026-12-31', period: '~ 12.31', popular: 0 },
  { name: '홍성 딸기 팝업', item: '홍성 딸기 6가지 품종 비교 시식', place: '성수동 (세부 장소 발표 전)',
    start: '2026-12-18', end: null, period: '12.18 –', popular: 0 },
  { name: '하츠베이커리', item: '샌드베이글 · 강남점 한정 타로두바이 샌드베이글', place: '신세계백화점 강남점 B1 스위트파크',
    start: '2026-11-26', end: null, period: '11.26부터 3개월', popular: 0 },
  { name: '블랭킷도넛', item: '당일 생산 생도넛', place: '갤러리아 압구정 명품관 B1 식품관',
    start: '2026-11-27', end: '2026-12-10', period: '11.27 – 12.10', popular: 0 },
  { name: '서울디저트페어 크리스마스전', item: '디저트 박람회', place: '일산 킨텍스 제1전시장',
    start: '2026-12-12', end: '2026-12-13', period: '12.12 – 12.13', popular: 0 },
  { name: '피에르 에르메 파리 크리스마스', item: '크리스마스 케이크 3종', place: '더현대 서울 · 갤러리아 압구정 등 시즌 팝업 매장',
    start: null, end: null, period: '기간 확인 중', popular: 0 },
];

// 수수료 (바꾸면 supabase/02_members.sql 의 place_order 숫자도 같이 바꿔야 해요)
const FEES = { base: 8000, rate: 0.1, delivery: { quick: 12000, parcel: 5000 } };

const PAGE_SIZE = 5;
const CLOSING_DAYS = 3; // 종료까지 이 날짜 이하로 남으면 "마감 임박"

const STEPS = [
  ['received', '접수'],
  ['assigned', '러너 배정'],
  ['purchased', '구매 완료'],
  ['shipping', '배송 중'],
  ['delivered', '완료'],
];

/* ------------------------------------------------------------
   연습용 결제
   실제 결제대행사 연결 없이 화면과 흐름만 보여줘요.
   - PRACTICE_CREDIT : 적립금 (연습용이라 고정값. 바꿔 보면 결제 금액에서 빠져요)
   - 상품값 결제 완료 표시는 이 브라우저에만 기억돼요.
------------------------------------------------------------ */
const PRACTICE_CREDIT = 0;
const PAY_METHOD_LABEL = {
  card: '신용 · 체크카드',
  tosspay: '토스페이',
  kakaopay: '카카오페이',
  naverpay: '네이버페이',
};

const practicePaid = (() => {
  const KEY = 'poprun-practice-paid';
  let ids = [];
  try { ids = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { /* 무시 */ }
  const set = new Set(ids);
  return {
    has: (id) => set.has(id),
    add: (id) => {
      set.add(id);
      try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch (e) { /* 무시 */ }
    },
  };
})();

const PHONE_RE = /^[0-9+\- ]{9,20}$/;
const PENDING_KEY = 'poprun-pending';

/* ---------------- 작은 도구들 ---------------- */
const $ = (id) => document.getElementById(id);
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
};

const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => dateStr(new Date());
const toDate = (s) => (s ? new Date(`${s}T00:00:00`) : null);

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const fmtDay = (s) => {
  const d = toDate(s);
  return d ? `${d.getMonth() + 1}.${d.getDate()} (${WEEK[d.getDay()]})` : '';
};
const fmtDateTime = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
};

const showMsg = (node, text) => { node.textContent = text; node.hidden = false; };
const hideMsg = (...nodes) => nodes.forEach((n) => { n.hidden = true; });

let toastTimer;
const toast = (text) => {
  let t = document.querySelector('.toast');
  if (!t) {
    t = el('div', 'toast');
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = text;
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600);
};

const heartIcon = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10z');
  svg.append(path);
  return svg;
};

/* ---------------- 앱 상태 ---------------- */
const app = {
  user: null,
  profile: null,
  popups: [],          // 목록에 보이는 팝업 (끝난 것 제외)
  popupById: new Map(),
  wishes: new Set(),   // 찜한 popup id
  cart: [],
  addresses: [],
  authReady: false,
};

/* ---------------- 배송비 묶음 계산 (같은 날 · 같은 건물) ---------------- */
const bundleKey = (item) => {
  const p = app.popupById.get(item.popup_id);
  return `${item.visit_date}|${p && p.building ? p.building : `popup-${item.popup_id}`}`;
};

const calcEstimate = (items, delivery) => {
  const groups = new Set(items.map(bundleKey));
  const price = items.reduce((s, i) => s + (i.est_price || 0), 0);
  const commission = items.reduce((s, i) => s + Math.round((i.est_price || 0) * FEES.rate), 0);
  const base = items.length * FEES.base;
  const deliveryTotal = groups.size * FEES.delivery[delivery];
  return {
    count: items.length,
    groups: groups.size,
    price,
    commission,
    base,
    delivery: deliveryTotal,
    total: price + commission + base + deliveryTotal,
  };
};

/* =============================================================
   시작
   ============================================================= */
document.addEventListener('DOMContentLoaded', async () => {
  setupNav();
  setupModals();
  setupList();
  setupAddForm();
  setupLogin();
  setupCheckout();
  setupMypage();

  await loadPopups();
  renderList();

  if (sb) {
    // 첫 로그인 상태(INITIAL_SESSION)를 받은 뒤 화면을 고름
    sb.auth.onAuthStateChange((event, session) => {
      // Supabase 안내대로, 콜백 안에서 바로 다른 요청을 하지 않고 한 박자 미룸
      setTimeout(() => handleAuth(event, session), 0);
    });
  } else {
    app.authReady = true;
    updateMemberUI();
    route();
  }

  window.addEventListener('hashchange', route);
});

/* =============================================================
   모바일 메뉴
   ============================================================= */
function setupNav() {
  const navToggle = document.querySelector('.nav-toggle');
  const nav = $('site-nav');

  // 휴대폰: 메뉴 버튼
  navToggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.textContent = open ? '닫기' : '메뉴';
  });

  nav.addEventListener('click', (e) => {
    if (e.target.closest('a, button') && nav.classList.contains('is-open')) {
      nav.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.textContent = '메뉴';
    }
  });

  // 로그인 / 로그아웃
  $('nav-account').addEventListener('click', async () => {
    if (!app.user) {
      openLogin();
      return;
    }
    if (sb) await sb.auth.signOut();
    if (location.hash.startsWith('#my')) location.hash = '#top';
    toast('로그아웃했어요.');
  });

  // 서브목록의 "진행 중 / 오픈 예정 / 마감 임박" → 목록 필터를 바꾸고 이동
  document.querySelectorAll('[data-filter-link]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      setListFilter(a.dataset.filterLink);
      if (location.hash !== '#popups') location.hash = '#popups';
      else $('popups').scrollIntoView();
    });
  });

  setupMegaMenu();
  setupLogoBlink();
}

/* 로고 → 메인: 내용이 살짝 흐려지며 깜빡하고 바뀜 */
function setupLogoBlink() {
  const logo = document.querySelector('.site-header .logo');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const FADE_OUT = 160; // ms, style.css 의 .is-blink 시간과 맞춤
  let busy = false;

  const goHome = () => {
    history.pushState(null, '', '#top');
    route();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  logo.addEventListener('click', (e) => {
    e.preventDefault();
    if (busy) return;

    if (reduceMotion.matches) {
      goHome();
      return;
    }

    busy = true;
    document.body.classList.add('is-blink');
    setTimeout(() => {
      goHome();
      // 바뀐 화면이 그려진 다음 프레임에 다시 선명하게
      requestAnimationFrame(() => {
        document.body.classList.remove('is-blink');
        busy = false;
      });
    }, FADE_OUT);
  });
}

/* 상단 메뉴: 마우스를 올리면 서브목록 3개가 한꺼번에 스르르 */
function setupMegaMenu() {
  const header = document.querySelector('.site-header');
  const gnav = $('gnav');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  const isPhone = window.matchMedia('(max-width: 640px)');
  const CLOSE_DELAY = 150; // 메뉴 → 서브목록으로 내려가는 사이 깜빡임 방지
  let closeTimer;

  const isOpen = () => header.classList.contains('is-menu-open');

  // 흰 띠 높이를 가장 긴 서브목록에 맞춤
  const fitBand = () => {
    const tallest = Math.max(...[...gnav.querySelectorAll('.gnav-sub')].map((s) => s.offsetHeight));
    header.style.setProperty('--band-h', `${tallest + 28}px`);
  };

  const open = () => {
    if (isPhone.matches) return;
    clearTimeout(closeTimer);
    fitBand();
    header.classList.add('is-menu-open');
  };

  const close = (delay = CLOSE_DELAY) => {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => header.classList.remove('is-menu-open'), delay);
  };

  // 마우스
  gnav.querySelectorAll('.gnav-item').forEach((item) => {
    item.addEventListener('mouseenter', () => { if (canHover.matches) open(); });
  });
  gnav.addEventListener('mouseleave', (e) => {
    // 흰 띠로 내려가는 중이면 닫지 않음
    if (canHover.matches && !e.relatedTarget?.closest?.('.gnav-band')) close();
  });
  header.querySelector('.gnav-band').addEventListener('mouseleave', (e) => {
    if (canHover.matches && !e.relatedTarget?.closest?.('#gnav')) close();
  });

  // 키보드: 메뉴에 초점이 들어오면 열고, 나가면 닫음
  gnav.addEventListener('focusin', open);
  gnav.addEventListener('focusout', (e) => { if (!gnav.contains(e.relatedTarget)) close(0); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(0); });

  // 마우스 없는 태블릿: 큰 메뉴를 누르면 열고, 다시 누르면 닫음
  gnav.querySelectorAll('.gnav-top').forEach((top) => {
    top.addEventListener('click', (e) => {
      if (canHover.matches || isPhone.matches) return;
      e.preventDefault();
      if (isOpen()) close(0); else open();
    });
  });
  document.addEventListener('click', (e) => {
    if (isOpen() && !e.target.closest('.site-header')) close(0);
  });

  // 서브목록을 누르면 닫음
  gnav.querySelectorAll('.gnav-sub a').forEach((a) => a.addEventListener('click', () => close(0)));
}

/* =============================================================
   창(dialog) 공통
   ============================================================= */
function setupModals() {
  document.querySelectorAll('dialog.modal').forEach((dlg) => {
    dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
    // 바깥 어두운 부분을 누르면 닫기
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  });

  document.querySelectorAll('[data-open-login]').forEach((b) => {
    b.addEventListener('click', () => openLogin());
  });
}

/* =============================================================
   화면 전환: #mypage, #my-... 이면 마이페이지, 나머지는 홈
   ============================================================= */
function route() {
  if (!app.authReady) return;

  const hash = location.hash;
  const wantsMypage = hash.startsWith('#my');
  const home = $('home-view');
  const mypage = $('mypage-view');

  if (wantsMypage && !app.user) {
    history.replaceState(null, '', location.pathname + location.search);
    home.hidden = false;
    mypage.hidden = true;
    requireLogin({ type: 'view', hash }, '마이페이지는 로그인 후에 볼 수 있어요.');
    return;
  }

  const wasMypage = !mypage.hidden;
  home.hidden = wantsMypage;
  mypage.hidden = !wantsMypage;

  if (wantsMypage) {
    renderMypage();
    loadOrders();
  }

  const target = findTarget(hash);

  // "배송 지역"처럼 접힌 질문으로 가면 펼쳐 줌
  if (target && target.tagName === 'DETAILS') target.open = true;

  // 화면을 바꾼 경우엔 브라우저가 이동하지 못했으니 직접 이동
  if (wasMypage !== wantsMypage) {
    if (target && hash !== '#mypage') target.scrollIntoView();
    else window.scrollTo(0, 0);
  }
}

// 주소의 #... 에 해당하는 요소 (로그인 후 돌아올 때 붙는 긴 값은 무시)
function findTarget(hash) {
  if (!/^#[\w-]+$/.test(hash || '')) return null;
  return document.getElementById(hash.slice(1));
}

/* =============================================================
   로그인이 필요한 동작
   ============================================================= */
function requireLogin(action, reason) {
  if (!sb) {
    toast('회원 기능은 아직 준비 중이에요.');
    return;
  }
  if (app.user) {
    runAction(action);
    return;
  }
  // 카카오 로그인은 페이지를 떠났다 돌아오므로 sessionStorage 에 기억
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(action)); } catch (e) { /* 무시 */ }
  openLogin(reason);
}

function runAction(action) {
  if (!action) return;
  if (action.type === 'wish') toggleWish(action.popupId, true);
  if (action.type === 'add') openAdd(action.popupId);
  if (action.type === 'view') location.hash = action.hash || '#mypage';
}

function runPending() {
  let action = null;
  try {
    action = JSON.parse(sessionStorage.getItem(PENDING_KEY));
    sessionStorage.removeItem(PENDING_KEY);
  } catch (e) { /* 무시 */ }
  runAction(action);
}

/* =============================================================
   로그인 상태가 바뀔 때
   ============================================================= */
async function handleAuth(event, session) {
  const user = session ? session.user : null;
  const changed = (user && user.id) !== (app.user && app.user.id);
  app.user = user;

  if (changed) {
    if (user) {
      await loadMemberData();
    } else {
      app.profile = null;
      app.wishes = new Set();
      app.cart = [];
      app.addresses = [];
    }
  }

  const firstTime = !app.authReady;
  app.authReady = true;
  updateMemberUI();

  if (user && (event === 'SIGNED_IN' || firstTime)) {
    $('login-modal').close();
    runPending();
  }

  if (firstTime || changed) route();
}

async function loadMemberData() {
  const uid = app.user.id;
  const [profile, wishes, cart, addresses] = await Promise.all([
    sb.from('profiles').select('id, name, phone').eq('id', uid).maybeSingle(),
    sb.from('wishes').select('popup_id'),
    sb.from('cart_items').select('id, popup_id, items, est_price, visit_date').order('created_at'),
    sb.from('addresses').select('id, label, address, is_default').order('created_at'),
  ]);

  [profile, wishes, cart, addresses].forEach((r) => { if (r.error) console.warn(r.error); });

  app.profile = profile.data || { id: uid, name: null, phone: null };
  app.wishes = new Set((wishes.data || []).map((w) => w.popup_id));
  app.cart = cart.data || [];
  app.addresses = addresses.data || [];
}

function updateMemberUI() {
  $('nav-account').textContent = app.user ? '로그아웃' : '로그인';
  $('cart-count').textContent = String(app.cart.length);
  renderList();
  renderCart();
  if (!$('mypage-view').hidden) renderMypage();
}

/* =============================================================
   팝업 목록
   ============================================================= */
async function loadPopups() {
  let source = FALLBACK_POPUPS;

  if (sb) {
    const { data, error } = await sb
      .from('popups')
      .select('id, name, item, place, building, start_date, end_date, period_label, image_url, request_count')
      .order('id');
    if (error) {
      console.warn('팝업 목록을 불러오지 못해 예비 데이터로 보여줘요.', error);
    } else {
      source = data.map((r) => ({
        id: r.id,
        name: r.name,
        item: r.item,
        place: r.place,
        building: r.building,
        start: r.start_date,
        end: r.end_date,
        period: r.period_label,
        image: r.image_url,
        popular: r.request_count,
      }));
    }
  }

  const today = toDate(todayStr());
  const DAY = 24 * 60 * 60 * 1000;

  const all = source.map((p, i) => {
    const start = toDate(p.start);
    const end = toDate(p.end);
    const status = start && start > today ? 'soon' : 'open';
    return {
      ...p,
      index: i,
      startTime: start ? start.getTime() : null,
      ended: Boolean(end && end < today),
      status,
      closing: Boolean(status === 'open' && end && (end - today) / DAY <= CLOSING_DAYS),
    };
  });

  app.popupById = new Map(all.filter((p) => p.id !== undefined).map((p) => [p.id, p]));
  app.popups = all.filter((p) => !p.ended);
}

const listState = { filter: 'all', sort: 'popular', page: 0 };

const sorters = {
  // 인기순: 신청 수가 많은 순. 같으면 원래 순서.
  popular: (a, b) => (b.popular - a.popular) || (a.index - b.index),
  // 최신순: 시작일이 늦은(최근) 순. 시작일을 모르는 팝업은 뒤로.
  latest: (a, b) => {
    if (a.startTime === b.startTime) return a.index - b.index;
    if (a.startTime === null) return 1;
    if (b.startTime === null) return -1;
    return b.startTime - a.startTime;
  },
};

function setupList() {
  const list = $('popup-list');

  document.querySelectorAll('#popups .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.filter !== undefined) {
        setListFilter(btn.dataset.filter);
        return;
      }
      listState.sort = btn.dataset.sort;
      listState.page = 0;
      list.style.minHeight = '';
      btn.parentElement.querySelectorAll('.seg-btn')
        .forEach((b) => b.classList.toggle('is-active', b === btn));
      renderList();
    });
  });

  // 화살표로 다음/이전 5개 (자동으로 넘어가지 않음, 스크롤 위치 그대로)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const goPage = (delta) => {
    list.style.minHeight = `${list.offsetHeight}px`;
    listState.page += delta;
    renderList();
    if (!reduceMotion.matches) {
      list.classList.remove('slide-next', 'slide-prev');
      void list.offsetWidth;
      list.classList.add(delta > 0 ? 'slide-next' : 'slide-prev');
    }
  };
  $('pager-prev').addEventListener('click', () => goPage(-1));
  $('pager-next').addEventListener('click', () => goPage(1));
}

// 필터 바꾸기 (목록 위 버튼, 상단 메뉴 서브목록 둘 다 여기로)
function setListFilter(value) {
  listState.filter = value;
  listState.page = 0;
  $('popup-list').style.minHeight = '';
  document.querySelectorAll('#popups [data-filter]')
    .forEach((b) => b.classList.toggle('is-active', b.dataset.filter === value));
  renderList();
}

const matchesFilter = (p) => {
  if (listState.filter === 'all') return true;
  if (listState.filter === 'closing') return p.closing;
  return p.status === listState.filter;
};

function popupActions(p) {
  const wrap = el('div', 'popup-actions');
  if (p.id === undefined) return wrap; // 예비 데이터에는 회원 기능 없음

  const on = app.wishes.has(p.id);
  const heart = el('button', `heart-btn${on ? ' is-on' : ''}`);
  heart.type = 'button';
  heart.setAttribute('aria-pressed', String(on));
  heart.setAttribute('aria-label', `${p.name} 찜하기`);
  heart.append(heartIcon());
  heart.addEventListener('click', () => {
    requireLogin({ type: 'wish', popupId: p.id }, '찜하려면 로그인이 필요해요.');
  });

  const add = el('button', 'btn btn-primary btn-small', p.status === 'soon' ? '미리 담기' : '담기');
  add.type = 'button';
  add.addEventListener('click', () => {
    requireLogin({ type: 'add', popupId: p.id }, '장바구니에 담으려면 로그인이 필요해요.');
  });

  wrap.append(heart, add);
  return wrap;
}

function renderPopupItem(p) {
  const li = el('li', 'popup');

  if (p.image) {
    const img = el('img', 'popup-thumb');
    img.src = p.image;
    img.alt = `${p.name} 디저트 사진`;
    img.loading = 'lazy';
    li.append(img);
  } else {
    const ph = el('div', 'ph ph-square ph-thumb');
    ph.append(el('span', 'ph-title', '이미지 준비중'));
    li.append(ph);
  }

  const main = el('div', 'popup-main');
  main.append(el('h3', 'popup-name', p.name), el('p', 'popup-item', p.item));

  const meta = el('dl', 'popup-meta');
  [['장소', p.place], ['기간', p.period]].forEach(([k, v]) => {
    const row = el('div');
    row.append(el('dt', '', k), el('dd', '', v));
    meta.append(row);
  });

  const status = el('p', `popup-status${p.status === 'soon' ? ' is-soon' : ''}`,
    p.status === 'soon' ? '오픈 예정' : '진행 중');
  if (p.closing) status.append(' ', el('span', 'tag', '마감 임박'));

  li.append(main, meta, status, popupActions(p));
  return li;
}

function renderList() {
  const list = $('popup-list');
  const items = app.popups
    .filter(matchesFilter)
    .sort(sorters[listState.sort]);

  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  listState.page = Math.min(listState.page, pages - 1);
  const shown = items.slice(listState.page * PAGE_SIZE, (listState.page + 1) * PAGE_SIZE);

  list.replaceChildren(...shown.map(renderPopupItem));
  $('popup-empty').hidden = items.length > 0;

  $('pager').hidden = pages <= 1;
  $('pager-count').textContent = `${listState.page + 1} / ${pages}`;
  $('pager-prev').disabled = listState.page === 0;
  $('pager-next').disabled = listState.page >= pages - 1;
}

/* =============================================================
   찜
   ============================================================= */
async function toggleWish(popupId, fromPending = false) {
  const had = app.wishes.has(popupId);
  if (fromPending && had) return; // 로그인 전에 누른 하트는 "찜하기"로만 처리

  // 먼저 화면을 바꾸고, 실패하면 되돌림
  if (had) app.wishes.delete(popupId); else app.wishes.add(popupId);
  renderList();
  if (!$('mypage-view').hidden) renderWishes();

  const { error } = had
    ? await sb.from('wishes').delete().eq('popup_id', popupId)
    : await sb.from('wishes').insert({ popup_id: popupId });

  if (error) {
    console.warn(error);
    if (had) app.wishes.add(popupId); else app.wishes.delete(popupId);
    renderList();
    if (!$('mypage-view').hidden) renderWishes();
    toast('찜을 저장하지 못했어요. 다시 시도해 주세요.');
    return;
  }
  toast(had ? '찜을 해제했어요.' : '찜했어요. 마이페이지에서 모아 볼 수 있어요.');
}

/* =============================================================
   담기 창
   ============================================================= */
let addingPopupId = null;

function openAdd(popupId) {
  const p = app.popupById.get(popupId);
  if (!p) return;
  addingPopupId = popupId;

  const form = $('add-form');
  form.reset();
  hideMsg($('add-error'));

  $('add-title').textContent = p.name;
  $('add-place').textContent = `${p.place} · ${p.period}`;

  // 희망 구매일: 오늘(또는 오픈일)부터 종료일까지
  const today = todayStr();
  const min = p.start && p.start > today ? p.start : today;
  const dateInput = form.elements.namedItem('visit_date');
  dateInput.min = min;
  dateInput.max = p.end || '';
  dateInput.value = min;

  $('add-modal').showModal();
}

function setupAddForm() {
  const form = $('add-form');
  const errBox = $('add-error');
  const field = (n) => form.elements.namedItem(n);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg(errBox);

    const visit = field('visit_date').value;
    const items = field('items').value.trim();
    const priceRaw = field('est_price').value;

    if (!visit) return showMsg(errBox, '희망 구매일을 골라 주세요.');
    if ((field('visit_date').min && visit < field('visit_date').min)
      || (field('visit_date').max && visit > field('visit_date').max)) {
      return showMsg(errBox, '팝업 기간 안의 날짜를 골라 주세요.');
    }
    if (!items) return showMsg(errBox, '원하는 메뉴와 수량을 적어 주세요.');

    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;

    const { data, error } = await sb
      .from('cart_items')
      .insert({
        popup_id: addingPopupId,
        items,
        est_price: priceRaw ? Math.max(0, Math.round(Number(priceRaw))) : null,
        visit_date: visit,
      })
      .select('id, popup_id, items, est_price, visit_date')
      .single();

    submit.disabled = false;

    if (error) {
      console.warn(error);
      return showMsg(errBox, '담지 못했어요. 잠시 후 다시 시도해 주세요.');
    }

    app.cart.push(data);
    $('request-done').hidden = true;
    $('add-modal').close();
    updateMemberUI();
    toast('장바구니에 담았어요.');
  });
}

/* =============================================================
   로그인 창
   ============================================================= */
let authMode = 'login';

function openLogin(reason) {
  $('login-reason').textContent = reason || '담기와 찜, 신청은 로그인 후에 할 수 있어요.';
  $('email-form').reset();
  hideMsg($('login-error'), $('login-ok'));
  setAuthMode('login');
  $('login-modal').showModal();
}

function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('[data-auth-mode]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.authMode === mode);
    b.setAttribute('aria-selected', String(b.dataset.authMode === mode));
  });
  document.querySelectorAll('.signup-only').forEach((n) => { n.hidden = mode !== 'signup'; });
  $('email-submit').textContent = mode === 'signup' ? '가입하기' : '로그인';
  $('email-form').elements.namedItem('password')
    .setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
  hideMsg($('login-error'), $('login-ok'));
}

const redirectUrl = () => (location.protocol.startsWith('http') ? location.origin + location.pathname : undefined);

function authErrorKo(error) {
  const m = (error && error.message) || '';
  if (/invalid login credentials/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.';
  if (/email not confirmed/i.test(m)) return '메일함에서 인증 링크를 먼저 눌러 주세요.';
  if (/already registered|already exists/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요.';
  if (/password/i.test(m) && /least|short|weak/i.test(m)) return '비밀번호를 6자 이상으로 더 길게 정해 주세요.';
  if (/rate limit|too many/i.test(m)) return '요청이 많아요. 잠시 후 다시 시도해 주세요.';
  if (/provider is not enabled|unsupported provider/i.test(m)) return '이 로그인 방법은 아직 켜져 있지 않아요.';
  return '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

function setupLogin() {
  const errBox = $('login-error');
  const okBox = $('login-ok');
  const form = $('email-form');
  const field = (n) => form.elements.namedItem(n);

  document.querySelectorAll('[data-auth-mode]').forEach((b) => {
    b.addEventListener('click', () => setAuthMode(b.dataset.authMode));
  });

  $('kakao-login').addEventListener('click', async () => {
    hideMsg(errBox, okBox);
    if (!sb) return showMsg(errBox, '회원 기능은 아직 준비 중이에요.');
    if (!redirectUrl()) {
      return showMsg(errBox, '카카오 로그인은 주소가 http:// 또는 https:// 로 시작할 때만 돼요. 안내에 따라 로컬 서버로 열어 주세요.');
    }
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'kakao',
      options: { redirectTo: redirectUrl() },
    });
    if (error) showMsg(errBox, authErrorKo(error));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg(errBox, okBox);
    if (!sb) return showMsg(errBox, '회원 기능은 아직 준비 중이에요.');

    const email = field('email').value.trim();
    const password = field('password').value;
    const name = field('name').value.trim();

    if (!email || !email.includes('@')) return showMsg(errBox, '이메일을 확인해 주세요.');
    if (password.length < 6) return showMsg(errBox, '비밀번호는 6자 이상이에요.');

    const submit = $('email-submit');
    submit.disabled = true;

    if (authMode === 'signup') {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: name ? { name } : {}, emailRedirectTo: redirectUrl() },
      });
      submit.disabled = false;
      if (error) return showMsg(errBox, authErrorKo(error));
      // 이미 가입된 이메일이면 identities 가 비어서 돌아옴
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return showMsg(errBox, '이미 가입된 이메일이에요. 로그인해 주세요.');
      }
      if (!data.session) {
        return showMsg(okBox, `${email} 으로 인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요.`);
      }
      return; // 바로 로그인된 경우 handleAuth 가 창을 닫음
    }

    const { error } = await sb.auth.signInWithPassword({ email, password });
    submit.disabled = false;
    if (error) showMsg(errBox, authErrorKo(error));
  });
}

/* =============================================================
   장바구니 · 신청
   ============================================================= */
const checkoutDelivery = () => $('checkout-form').querySelector('input[name="delivery"]:checked').value;

function renderCart() {
  const member = Boolean(app.user);
  $('cart-guest').hidden = member;
  $('cart-member').hidden = !member;
  if (!member) return;

  const done = !$('request-done').hidden;
  const empty = app.cart.length === 0;
  $('cart-empty').hidden = !empty || done;
  $('cart-grid').hidden = empty;
  if (empty) return;

  // 같은 묶음의 두 번째부터는 "배송비 묶음" 표시
  const seen = new Set();
  const list = $('cart-list');
  list.replaceChildren(...app.cart.map((item) => {
    const p = app.popupById.get(item.popup_id);
    const li = el('li', 'cart-item');

    const head = el('div');
    const h = el('h3', '', p ? p.name : '팝업');
    const key = bundleKey(item);
    if (seen.has(key)) h.append(el('span', 'bundle-note', '배송비 묶음'));
    seen.add(key);

    const priceText = item.est_price ? ` · 예상 ${won(item.est_price)}` : '';
    head.append(h, el('p', 'cart-item-meta', `희망일 ${fmtDay(item.visit_date)}${p ? ` · ${p.place}` : ''}${priceText}`));

    const remove = el('button', 'cart-item-remove', '빼기');
    remove.type = 'button';
    remove.addEventListener('click', () => removeCartItem(item.id));

    li.append(head, remove, el('p', 'cart-item-items', item.items));
    return li;
  }));

  updateEstimate();
  fillCheckoutDefaults();
}

// 지금 결제(기본료 + 배송비 - 적립금) / 구매 후 결제(상품값 + 수수료) 나눠 계산
function payNowAmounts() {
  const est = calcEstimate(app.cart, checkoutDelivery());
  const credit = Math.min(PRACTICE_CREDIT, est.base + est.delivery);
  return { ...est, credit, now: est.base + est.delivery - credit, later: est.price + est.commission };
}

function updateEstimate() {
  const a = payNowAmounts();
  $('est-count').textContent = String(a.count);
  $('est-base').textContent = won(a.base);
  $('est-groups').textContent = String(a.groups);
  $('est-delivery').textContent = won(a.delivery);
  $('est-credit').textContent = a.credit ? `−${won(a.credit)}` : '0원';
  $('est-now').textContent = won(a.now);
  $('est-price').textContent = won(a.price);
  $('est-fee').textContent = won(a.commission);
  $('est-later').textContent = won(a.later);
  $('checkout-submit').textContent = `${won(a.now)} 결제하고 신청하기`;
}

async function removeCartItem(id) {
  const { error } = await sb.from('cart_items').delete().eq('id', id);
  if (error) {
    console.warn(error);
    toast('빼지 못했어요. 다시 시도해 주세요.');
    return;
  }
  app.cart = app.cart.filter((i) => i.id !== id);
  updateMemberUI();
}

// 회원 정보 · 저장한 배송지로 신청서 미리 채우기 (비어 있는 칸만)
function fillCheckoutDefaults() {
  const form = $('checkout-form');
  const field = (n) => form.elements.namedItem(n);

  if (app.profile) {
    if (!field('name').value && app.profile.name) field('name').value = app.profile.name;
    if (!field('phone').value && app.profile.phone) field('phone').value = app.profile.phone;
  }

  const select = $('saved-address');
  $('saved-address-field').hidden = app.addresses.length === 0;
  select.replaceChildren(
    new Option('직접 입력', ''),
    ...app.addresses.map((a) => new Option(a.label ? `${a.label} · ${a.address}` : a.address, String(a.id))),
  );

  const def = app.addresses.find((a) => a.is_default) || app.addresses[0];
  if (!field('address').value && def) field('address').value = def.address;

  // 지금 적힌 주소와 같은 저장 배송지가 있으면 선택해 둠
  const match = app.addresses.find((a) => a.address === field('address').value.trim());
  select.value = match ? String(match.id) : '';
}

function setupCheckout() {
  const form = $('checkout-form');
  const errBox = $('checkout-error');
  const field = (n) => form.elements.namedItem(n);

  form.querySelectorAll('input[name="delivery"]').forEach((r) => r.addEventListener('change', updateEstimate));

  $('saved-address').addEventListener('change', (e) => {
    const a = app.addresses.find((x) => String(x.id) === e.target.value);
    field('address').value = a ? a.address : '';
    if (!a) field('address').focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg(errBox);

    const name = field('name').value.trim();
    const phone = field('phone').value.trim();
    const address = field('address').value.trim();

    if (!name) return showMsg(errBox, '이름을 적어 주세요.');
    if (!PHONE_RE.test(phone)) return showMsg(errBox, '연락처는 숫자와 - 만 써서 입력해 주세요.');
    if (!address) return showMsg(errBox, '받을 주소를 적어 주세요.');
    if (app.cart.length === 0) return showMsg(errBox, '장바구니가 비어 있어요.');

    // 연습용 결제 창 → 결제 완료되면 신청 확정
    const paid = await openPay({
      what: `신청 결제 · 팝업 ${app.cart.length}곳`,
      amount: payNowAmounts().now,
      method: form.querySelector('input[name="pay_method"]:checked').value,
    });
    if (!paid) return showMsg(errBox, '결제를 취소했어요. 결제해야 신청이 확정돼요.');

    const submit = $('checkout-submit');
    submit.disabled = true;
    submit.textContent = '신청 확정 중…';

    const { error } = await sb.rpc('place_order', {
      p_delivery: checkoutDelivery(),
      p_name: name,
      p_phone: phone,
      p_address: address,
    });

    submit.disabled = false;
    updateEstimate();

    if (error) {
      console.error(error);
      return showMsg(errBox, error.message || '신청서를 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
    }

    // 배송지 저장 (같은 주소가 없을 때만)
    if (field('save_address').checked && !app.addresses.some((a) => a.address === address)) {
      await sb.from('addresses').insert({ address, is_default: app.addresses.length === 0 });
    }
    // 회원 정보가 비어 있으면 이번에 쓴 이름 · 연락처로 채움
    if (app.profile && (!app.profile.name || !app.profile.phone)) {
      await sb.from('profiles').update({
        name: app.profile.name || name,
        phone: app.profile.phone || phone,
      }).eq('id', app.user.id);
    }

    await loadMemberData();
    $('request-done').hidden = false;
    updateMemberUI();
    $('request-done').scrollIntoView({ block: 'center' });
  });
}

/* =============================================================
   연습용 결제 창
   openPay(...) → 결제 완료면 true, 창을 닫으면 false
   ============================================================= */
function openPay({ what, amount, method }) {
  const dlg = $('pay-modal');
  const state = $('pay-state');
  const stateText = $('pay-state-text');
  const confirmBtn = $('pay-confirm');

  $('pay-what').textContent = what;
  $('pay-method').textContent = PAY_METHOD_LABEL[method] || PAY_METHOD_LABEL.card;
  $('pay-amount').textContent = won(amount);
  state.hidden = true;
  state.classList.remove('is-running', 'is-done');
  confirmBtn.hidden = false;
  confirmBtn.disabled = false;
  confirmBtn.textContent = amount > 0 ? `${won(amount)} 결제하기` : '0원 결제하기 (적립금 사용)';

  return new Promise((resolve) => {
    let finished = false;
    let timers = [];

    const cleanup = (result) => {
      timers.forEach(clearTimeout);
      confirmBtn.removeEventListener('click', onConfirm);
      dlg.removeEventListener('close', onClose);
      resolve(result);
    };

    const onClose = () => cleanup(finished);

    const onConfirm = () => {
      confirmBtn.disabled = true;
      confirmBtn.hidden = true;
      state.hidden = false;
      stateText.textContent = '결제 중…';
      state.classList.add('is-running');

      timers.push(setTimeout(() => {
        state.classList.remove('is-running');
        state.classList.add('is-done');
        stateText.textContent = '결제 완료';
        finished = true;
        timers.push(setTimeout(() => dlg.close(), 700));
      }, 1200));
    };

    confirmBtn.addEventListener('click', onConfirm);
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  });
}

/* =============================================================
   마이페이지
   ============================================================= */
function setupMypage() {
  $('logout-btn').addEventListener('click', async () => {
    if (sb) await sb.auth.signOut();
    location.hash = '#top';
    toast('로그아웃했어요.');
  });

  // 배송지 추가
  const addrForm = $('address-form');
  addrForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('address-error');
    hideMsg(errBox);
    const label = addrForm.elements.namedItem('label').value.trim();
    const address = addrForm.elements.namedItem('address').value.trim();
    if (!address) return showMsg(errBox, '주소를 적어 주세요.');

    const { error } = await sb.from('addresses').insert({
      label: label || null,
      address,
      is_default: app.addresses.length === 0,
    });
    if (error) {
      console.warn(error);
      return showMsg(errBox, '저장하지 못했어요. 다시 시도해 주세요.');
    }
    addrForm.reset();
    await reloadAddresses();
  });

  // 내 정보 저장
  const profileForm = $('profile-form');
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('profile-error');
    const okBox = $('profile-ok');
    hideMsg(errBox, okBox);

    const name = profileForm.elements.namedItem('name').value.trim();
    const phone = profileForm.elements.namedItem('phone').value.trim();
    if (phone && !PHONE_RE.test(phone)) return showMsg(errBox, '연락처는 숫자와 - 만 써서 입력해 주세요.');

    const { error } = await sb.from('profiles')
      .update({ name: name || null, phone: phone || null })
      .eq('id', app.user.id);
    if (error) {
      console.warn(error);
      return showMsg(errBox, '저장하지 못했어요. 다시 시도해 주세요.');
    }
    app.profile = { ...app.profile, name: name || null, phone: phone || null };
    $('my-name').textContent = displayName();
    showMsg(okBox, '저장했어요.');
  });
}

function displayName() {
  if (app.profile && app.profile.name) return app.profile.name;
  if (app.user && app.user.email) return app.user.email.split('@')[0];
  return '회원';
}

function renderMypage() {
  if (!app.user) return;
  $('my-name').textContent = displayName();
  $('my-credit').textContent = won(PRACTICE_CREDIT);
  renderWishes();
  renderAddresses();

  const pf = $('profile-form');
  const provider = (app.user.app_metadata && app.user.app_metadata.provider) || 'email';
  $('profile-email').value = `${app.user.email || '이메일 없음'} · ${provider === 'kakao' ? '카카오' : '이메일'}`;
  pf.elements.namedItem('name').value = (app.profile && app.profile.name) || '';
  pf.elements.namedItem('phone').value = (app.profile && app.profile.phone) || '';
  hideMsg($('profile-error'), $('profile-ok'));
}

// 신청 내역
async function loadOrders() {
  const box = $('orders-list');
  if (!app.user) return;
  box.replaceChildren(el('p', 'my-empty', '불러오는 중…'));

  const { data, error } = await sb
    .from('orders')
    .select('id, created_at, delivery, base_fee_total, commission_total, delivery_total, est_items_total, '
      + 'requests(id, popup_id, items, est_price, visit_date, status, delivery_fee, popups(name, place))')
    .order('created_at', { ascending: false });

  if (error) {
    console.warn(error);
    box.replaceChildren(el('p', 'my-empty', '신청 내역을 불러오지 못했어요.'));
    return;
  }
  if (!data.length) {
    box.replaceChildren(el('p', 'my-empty', '아직 신청한 내역이 없어요.'));
    return;
  }
  box.replaceChildren(...data.map(renderOrder));
}

function renderOrder(order) {
  const card = el('article', 'order');
  const reqs = order.requests || [];

  const head = el('div', 'order-head');
  head.append(
    el('p', 'order-date', `${fmtDateTime(order.created_at)} 신청 · ${order.delivery === 'quick' ? '당일 퀵' : '다음 날 택배'}`),
  );
  const total = order.base_fee_total + order.commission_total + order.delivery_total + order.est_items_total;
  const sum = el('p', 'order-sum', '예상 합계');
  sum.append(el('strong', '', won(total)));
  head.append(sum);
  card.append(head);

  reqs.forEach((r) => {
    const box = el('div', 'order-req');
    const name = r.popups ? r.popups.name : (app.popupById.get(r.popup_id) || {}).name || '팝업';
    box.append(el('h3', '', name));
    box.append(el('p', 'order-req-meta', `희망일 ${fmtDay(r.visit_date)} · ${r.items}`));

    if (r.status === 'cancelled') {
      box.append(el('p', 'order-cancelled', '취소된 신청'));
    } else {
      const idx = STEPS.findIndex(([k]) => k === r.status);
      const ol = el('ol', 'progress');
      ol.setAttribute('aria-label', `진행 상황: ${STEPS[idx] ? STEPS[idx][1] : ''}`);
      STEPS.forEach(([, label], i) => {
        ol.append(el('li', i < idx ? 'is-done' : i === idx ? 'is-now' : '', label));
      });
      box.append(ol);
    }
    card.append(box);
  });

  const active = reqs.filter((r) => r.status !== 'cancelled');

  // 결제 상태 (연습용)
  if (active.length) card.append(renderOrderPay(order, active));

  // 모두 "접수" 단계(또는 취소)일 때만 직접 취소 가능
  if (active.length && active.every((r) => r.status === 'received')) {
    const foot = el('div', 'order-foot');
    const btn = el('button', 'link-btn', '신청 취소');
    btn.type = 'button';
    btn.addEventListener('click', () => cancelOrder(order.id));
    foot.append(btn);
    card.append(foot);
  }
  return card;
}

// 주문별 결제 줄: ① 신청 결제(완료) ② 상품값 결제(대기 / 결제하기 / 완료)
function renderOrderPay(order, active) {
  const box = el('div', 'order-pay');

  const first = el('div', 'order-pay-row');
  first.append(
    el('span', '', `신청 결제 (기본료 + 배송비) ${won(order.base_fee_total + order.delivery_total)}`),
    el('span', 'paid', '결제 완료'),
  );
  box.append(first);

  const second = el('div', 'order-pay-row');
  const laterAmount = order.est_items_total + order.commission_total;
  second.append(el('span', '', `상품값 + 구매 수수료 (예상 ${won(laterAmount)})`));

  const bought = active.some((r) => ['purchased', 'shipping', 'delivered'].includes(r.status));
  const shipped = active.some((r) => ['shipping', 'delivered'].includes(r.status));

  if (shipped || practicePaid.has(order.id)) {
    second.append(el('span', 'paid', '결제 완료'));
    box.append(second);
  } else if (bought) {
    const btn = el('button', 'btn btn-primary btn-small', '상품값 결제하기');
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      const ok = await openPay({ what: '상품값 결제 · 영수증 기준', amount: laterAmount, method: 'card' });
      if (!ok) return;
      practicePaid.add(order.id);
      toast('상품값 결제가 끝났어요. 곧 배송이 출발해요.');
      loadOrders();
    });
    second.append(btn);
    box.append(second, el('p', 'order-pay-hint', '구매가 끝났어요. 영수증을 확인하고 결제하면 배송이 출발해요.'));
  } else {
    second.append(el('span', 'waiting', '구매 후 결제'));
    box.append(second, el('p', 'order-pay-hint', '러너가 구매를 마치면 영수증과 함께 메일을 보내드려요. 그때 여기서 결제해요.'));
  }
  return box;
}

async function cancelOrder(orderId) {
  // eslint-disable-next-line no-alert
  if (!window.confirm('이 신청을 취소할까요?')) return;
  const { error } = await sb.rpc('cancel_order', { p_order: orderId });
  if (error) {
    toast(error.message || '취소하지 못했어요.');
    return;
  }
  toast('신청을 취소했어요.');
  loadOrders();
}

// 찜한 팝업
function renderWishes() {
  const list = $('wish-list');
  const items = [...app.wishes].map((id) => app.popupById.get(id)).filter(Boolean);

  if (!items.length) {
    list.replaceChildren(el('li', 'my-empty', '찜한 팝업이 없어요. 팝업 목록에서 하트를 눌러 보세요.'));
    return;
  }

  list.replaceChildren(...items.map((p) => {
    const li = el('li');
    const info = el('div');
    info.append(el('h3', '', p.name), el('p', '', `${p.place} · ${p.ended ? '종료' : p.period}`));

    const actions = el('div', 'row-actions');
    if (!p.ended) {
      const add = el('button', 'btn btn-primary btn-small', '담기');
      add.type = 'button';
      add.addEventListener('click', () => openAdd(p.id));
      actions.append(add);
    }
    const off = el('button', 'link-btn is-muted', '찜 해제');
    off.type = 'button';
    off.addEventListener('click', () => toggleWish(p.id));
    actions.append(off);

    li.append(info, actions);
    return li;
  }));
}

// 배송지
async function reloadAddresses() {
  const { data, error } = await sb.from('addresses').select('id, label, address, is_default').order('created_at');
  if (!error) app.addresses = data;
  renderAddresses();
  renderCart();
}

function renderAddresses() {
  const list = $('address-list');
  if (!app.addresses.length) {
    list.replaceChildren(el('li', 'my-empty', '저장한 배송지가 없어요.'));
    return;
  }

  list.replaceChildren(...app.addresses.map((a) => {
    const li = el('li');
    const info = el('div');
    const line = el('p', '', a.address);
    if (a.is_default) line.append(el('span', 'default-mark', '기본'));
    info.append(line);
    if (a.label) info.append(el('p', 'addr-label', a.label));

    const actions = el('div', 'row-actions');
    if (!a.is_default) {
      const def = el('button', 'link-btn', '기본으로');
      def.type = 'button';
      def.addEventListener('click', () => setDefaultAddress(a.id));
      actions.append(def);
    }
    const del = el('button', 'link-btn is-muted', '삭제');
    del.type = 'button';
    del.addEventListener('click', () => deleteAddress(a.id));
    actions.append(del);

    li.append(info, actions);
    return li;
  }));
}

async function setDefaultAddress(id) {
  // 기존 기본 해제 → 새 기본 지정
  const r1 = await sb.from('addresses').update({ is_default: false }).eq('is_default', true);
  const r2 = await sb.from('addresses').update({ is_default: true }).eq('id', id);
  if (r1.error || r2.error) toast('바꾸지 못했어요. 다시 시도해 주세요.');
  await reloadAddresses();
}

async function deleteAddress(id) {
  const { error } = await sb.from('addresses').delete().eq('id', id);
  if (error) toast('지우지 못했어요. 다시 시도해 주세요.');
  await reloadAddresses();
}
