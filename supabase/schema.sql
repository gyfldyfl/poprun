-- =============================================================
-- POPRUN Supabase 스키마
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run 하세요.
-- 처음 한 번만 실행하는 파일이에요. (다시 실행하면 이미 있다는 오류가 나요)
--
-- 만드는 것
--   1. popups    : 팝업 목록 (누구나 읽기 / 수정은 대시보드에서 운영자만)
--   2. requests  : 대리구매 신청서 (누구나 넣기만 / 읽기는 운영자만)
--   3. 신청이 들어오면 해당 팝업의 request_count 가 1 올라가는 트리거
--      → 사이트의 "인기순"은 이 숫자로 정렬돼요.
-- =============================================================


-- -------------------------------------------------------------
-- 1. 팝업
-- -------------------------------------------------------------
create table public.popups (
  id            bigint generated always as identity primary key,
  name          text not null,
  item          text not null,                 -- 대표 메뉴 한 줄
  place         text not null,
  start_date    date,                          -- 모르면 비워 두기
  end_date      date,                          -- 모르면 비워 두기
  period_label  text not null,                 -- 화면에 보이는 기간 문구 (예: '~ 12.10')
  image_url     text,                          -- 사진 주소 (없으면 "이미지 준비중")
  is_published  boolean not null default true, -- false 면 사이트에서 숨김
  request_count integer not null default 0,    -- 신청 수 (트리거가 자동으로 올림)
  created_at    timestamptz not null default now(),

  constraint popups_dates_ok check (
    start_date is null or end_date is null or start_date <= end_date
  )
);

comment on table public.popups is 'POPRUN 팝업 목록. 대시보드 Table Editor 에서 추가·수정';


-- -------------------------------------------------------------
-- 2. 대리구매 신청서
-- -------------------------------------------------------------
create table public.requests (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  popup_id   bigint not null references public.popups (id),
  items      text not null,      -- 원하는 메뉴와 수량
  est_price  integer,            -- 손님이 적은 예상 상품 금액
  delivery   text not null,      -- quick(당일 퀵) / parcel(다음 날 택배)
  name       text not null,
  phone      text not null,
  address    text not null,
  status     text not null default 'received',  -- 운영자가 진행 상황 관리용
  memo       text,                              -- 운영자 메모

  constraint requests_items_len   check (char_length(items)   between 1 and 500),
  constraint requests_name_len    check (char_length(name)    between 1 and 50),
  constraint requests_address_len check (char_length(address) between 1 and 200),
  constraint requests_phone_fmt   check (phone ~ '^[0-9+\- ]{9,20}$'),
  constraint requests_price_range check (est_price is null or est_price between 0 and 10000000),
  constraint requests_delivery    check (delivery in ('quick', 'parcel')),
  constraint requests_status      check (status in ('received', 'assigned', 'purchased', 'delivered', 'cancelled'))
);

comment on table public.requests is 'POPRUN 대리구매 신청서. 개인정보가 있으니 공개 읽기 금지';

create index requests_popup_id_idx on public.requests (popup_id);
create index requests_created_at_idx on public.requests (created_at desc);


-- -------------------------------------------------------------
-- 3. 신청이 들어오면 인기 점수(request_count) +1
--    방문자는 popups 를 수정할 권한이 없으므로 security definer 로 실행
-- -------------------------------------------------------------
create function public.bump_popup_request_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.popups
     set request_count = request_count + 1
   where id = new.popup_id;
  return new;
end;
$$;

create trigger requests_bump_popup_count
after insert on public.requests
for each row execute function public.bump_popup_request_count();


-- -------------------------------------------------------------
-- 4. 권한 (RLS)
--    anon = 사이트 방문자, authenticated = 로그인한 사용자
--    운영자는 대시보드(service role)로 보므로 RLS 를 거치지 않아요.
-- -------------------------------------------------------------
alter table public.popups   enable row level security;
alter table public.requests enable row level security;

-- 기본으로 주어지는 권한을 걷어내고 필요한 것만 다시 줌
revoke all on public.popups   from anon, authenticated;
revoke all on public.requests from anon, authenticated;

-- 팝업: 공개된 것만 읽기
grant select on public.popups to anon, authenticated;

create policy "공개된 팝업은 누구나 읽기"
  on public.popups
  for select
  to anon, authenticated
  using (is_published);

-- 신청서: 넣기만 가능. status, memo, request 수 같은 칸은 손님이 건드릴 수 없음
grant insert (popup_id, items, est_price, delivery, name, phone, address)
  on public.requests to anon, authenticated;

create policy "공개된 팝업에만 신청 가능"
  on public.requests
  for insert
  to anon, authenticated
  with check (
    exists (
      select 1 from public.popups p
       where p.id = popup_id
         and p.is_published
    )
  );

-- requests 에는 select / update / delete 정책이 없으므로
-- 방문자는 다른 사람의 신청서를 읽거나 고칠 수 없어요.


-- -------------------------------------------------------------
-- 5. 처음 넣어 둘 팝업 (2026.12.09 기준 검색 결과)
--    request_count 는 0 에서 시작해요.
-- -------------------------------------------------------------
insert into public.popups (name, item, place, start_date, end_date, period_label) values
  ('SNOWS',                        '홋카이도 겨울 시즌 디저트',                         '더현대 서울 B1',                                 null,         '2026-12-10', '~ 12.10'),
  ('뿔바투 쿠키 하우스',            'TXT 캐릭터 · 메종엠오 협업 쿠키',                   '신세계백화점 강남점 B1 특설 행사장',              '2026-12-04', '2026-12-13', '12.04 – 12.13'),
  ('타워아이스크림',                '아이스크림 팝업',                                   '롯데월드타워',                                   null,         '2026-12-19', '~ 12.19'),
  ('베즐리 크리스마스 팝업',        '케이크 · 크로넛 · 컵케이크 · 쿠키 신제품 12종',     '더현대 서울 5F 사운즈 포레스트',                 null,         '2026-12-31', '~ 12.31'),
  ('홍성 딸기 팝업',                '홍성 딸기 6가지 품종 비교 시식',                    '성수동 (세부 장소 발표 전)',                      '2026-12-18', null,         '12.18 –'),
  ('하츠베이커리',                  '샌드베이글 · 강남점 한정 타로두바이 샌드베이글',    '신세계백화점 강남점 B1 스위트파크',               '2026-11-26', null,         '11.26부터 3개월'),
  ('블랭킷도넛',                    '당일 생산 생도넛',                                  '갤러리아 압구정 명품관 B1 식품관',                '2026-11-27', '2026-12-10', '11.27 – 12.10'),
  ('서울디저트페어 크리스마스전',   '디저트 박람회',                                     '일산 킨텍스 제1전시장',                          '2026-12-12', '2026-12-13', '12.12 – 12.13'),
  ('피에르 에르메 파리 크리스마스', '크리스마스 케이크 3종',                             '더현대 서울 · 갤러리아 압구정 등 시즌 팝업 매장', null,         null,         '기간 확인 중');
