-- =============================================================
-- POPRUN 회원 기능 (로그인 · 마이페이지 · 찜 · 장바구니)
-- schema.sql 을 실행한 뒤에, 이 파일을 SQL Editor 에 통째로 붙여 넣고 Run.
-- 처음 한 번만 실행하는 파일이에요.
--
-- 만드는 것
--   1. popups.building   : 배송비 묶음 계산용 건물 이름
--   2. profiles          : 회원 정보 (이름, 연락처)
--   3. addresses         : 저장한 배송지
--   4. wishes            : 찜
--   5. cart_items        : 장바구니 (팝업별 신청서)
--   6. orders            : 한 번에 신청한 묶음
--   7. requests 변경      : 회원·주문과 연결, 희망 구매일, 배송비
--   8. place_order()     : 장바구니 → 신청 (배송비는 같은 날 · 같은 건물이면 한 번)
--   9. cancel_order()    : "접수" 단계에서만 손님이 직접 취소
-- =============================================================


-- -------------------------------------------------------------
-- 1. 팝업이 있는 건물 (같은 날 · 같은 건물이면 배송비 한 번)
--    비어 있으면 그 팝업은 항상 따로 계산돼요.
-- -------------------------------------------------------------
alter table public.popups add column building text;

comment on column public.popups.building is
  '배송비 묶음 기준 건물 이름. 같은 이름끼리 묶임. 비우면 따로 계산';

update public.popups set building = '더현대 서울'          where name in ('SNOWS', '베즐리 크리스마스 팝업');
update public.popups set building = '신세계백화점 강남점'  where name in ('뿔바투 쿠키 하우스', '하츠베이커리');
update public.popups set building = '롯데월드타워'         where name = '타워아이스크림';
update public.popups set building = '갤러리아 압구정'      where name = '블랭킷도넛';
update public.popups set building = '킨텍스'               where name = '서울디저트페어 크리스마스전';
-- 홍성 딸기 팝업(장소 미정), 피에르 에르메(여러 매장)는 비워 둠


-- -------------------------------------------------------------
-- 2. 회원 정보
--    가입하면 자동으로 한 줄 생겨요. (카카오 닉네임이나 가입 때 적은 이름)
-- -------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text check (name is null or char_length(name) between 1 and 50),
  phone      text check (phone is null or phone ~ '^[0-9+\- ]{9,20}$'),
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (
    new.id,
    left(nullif(trim(coalesce(
      new.raw_user_meta_data ->> 'name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'preferred_username',
      new.raw_user_meta_data ->> 'user_name',
      ''
    )), ''), 50)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();


-- -------------------------------------------------------------
-- 3. 저장한 배송지
-- -------------------------------------------------------------
create table public.addresses (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label      text check (label is null or char_length(label) <= 20),  -- 예: 집, 회사
  address    text not null check (char_length(address) between 1 and 200),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index addresses_user_id_idx on public.addresses (user_id);


-- -------------------------------------------------------------
-- 4. 찜
-- -------------------------------------------------------------
create table public.wishes (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  popup_id   bigint not null references public.popups (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, popup_id)
);


-- -------------------------------------------------------------
-- 5. 장바구니 (팝업별 신청서를 담아 둠)
-- -------------------------------------------------------------
create table public.cart_items (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  popup_id   bigint not null references public.popups (id) on delete cascade,
  items      text not null check (char_length(items) between 1 and 500),
  est_price  integer check (est_price is null or est_price between 0 and 10000000),
  visit_date date not null,   -- 희망 구매일
  created_at timestamptz not null default now()
);

create index cart_items_user_id_idx on public.cart_items (user_id);


-- -------------------------------------------------------------
-- 6. 주문 (한 번에 신청한 묶음)
-- -------------------------------------------------------------
create table public.orders (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  created_at       timestamptz not null default now(),
  delivery         text not null check (delivery in ('quick', 'parcel')),
  name             text not null check (char_length(name) between 1 and 50),
  phone            text not null check (phone ~ '^[0-9+\- ]{9,20}$'),
  address          text not null check (char_length(address) between 1 and 200),
  base_fee_total   integer not null default 0,  -- 기본료 합계
  commission_total integer not null default 0,  -- 구매 수수료 합계
  delivery_total   integer not null default 0,  -- 배송비 합계
  est_items_total  integer not null default 0   -- 손님이 적은 예상 상품 금액 합계
);

create index orders_user_id_idx on public.orders (user_id, created_at desc);


-- -------------------------------------------------------------
-- 7. 기존 신청서(requests)를 회원 · 주문과 연결
--    예전 비회원 신청은 user_id, order_id 가 비어 있는 채로 남아요(운영자만 봄).
-- -------------------------------------------------------------
alter table public.requests
  add column user_id      uuid references auth.users (id) on delete cascade,
  add column order_id     uuid references public.orders (id) on delete cascade,
  add column visit_date   date,
  add column delivery_fee integer not null default 0;

create index requests_order_id_idx on public.requests (order_id);
create index requests_user_id_idx  on public.requests (user_id);

-- 진행 단계에 "배송 중" 추가
alter table public.requests drop constraint requests_status;
alter table public.requests add constraint requests_status
  check (status in ('received', 'assigned', 'purchased', 'shipping', 'delivered', 'cancelled'));

-- 이제 신청은 로그인 후 place_order() 로만 받음 → 비회원 직접 넣기 막기
drop policy "공개된 팝업에만 신청 가능" on public.requests;
revoke insert on public.requests from anon, authenticated;


-- -------------------------------------------------------------
-- 8. 장바구니 → 신청
--    - 기본료 8,000원 × 팝업 수
--    - 구매 수수료: 예상 상품 금액의 10%
--    - 배송비: (희망 구매일, 건물) 묶음마다 한 번
--              당일 퀵 12,000원 / 다음 날 택배 5,000원
--    ※ 사이트의 수수료 숫자를 바꾸면 여기 숫자도 같이 바꿔야 해요.
-- -------------------------------------------------------------
create function public.place_order(
  p_delivery text,
  p_name     text,
  p_phone    text,
  p_address  text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_today    date := (now() at time zone 'Asia/Seoul')::date;
  v_fee_unit integer;
  v_order    uuid;
  v_bad      text;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.';
  end if;

  if p_delivery not in ('quick', 'parcel') then
    raise exception '배송 방법을 다시 골라 주세요.';
  end if;
  v_fee_unit := case p_delivery when 'quick' then 12000 else 5000 end;

  if not exists (select 1 from public.cart_items where user_id = v_uid) then
    raise exception '장바구니가 비어 있어요.';
  end if;

  -- 공개 중인 팝업인지, 희망 구매일이 오늘 이후 · 팝업 기간 안인지 확인
  select p.name into v_bad
    from public.cart_items c
    join public.popups p on p.id = c.popup_id
   where c.user_id = v_uid
     and (   not p.is_published
          or c.visit_date < v_today
          or (p.start_date is not null and c.visit_date < p.start_date)
          or (p.end_date   is not null and c.visit_date > p.end_date))
   limit 1;

  if v_bad is not null then
    raise exception '"%" 희망 구매일을 다시 골라 주세요.', v_bad;
  end if;

  insert into public.orders (user_id, delivery, name, phone, address)
  values (v_uid, p_delivery, trim(p_name), trim(p_phone), trim(p_address))
  returning id into v_order;

  insert into public.requests
    (user_id, order_id, popup_id, items, est_price, visit_date,
     delivery, name, phone, address, delivery_fee)
  select v_uid, v_order, c.popup_id, c.items, c.est_price, c.visit_date,
         p_delivery, trim(p_name), trim(p_phone), trim(p_address),
         case when row_number() over (
                     partition by c.visit_date, coalesce(p.building, 'popup-' || p.id)
                     order by c.id) = 1
              then v_fee_unit else 0 end
    from public.cart_items c
    join public.popups p on p.id = c.popup_id
   where c.user_id = v_uid;

  update public.orders o
     set base_fee_total   = s.cnt * 8000,
         commission_total = s.commission,
         delivery_total   = s.delivery,
         est_items_total  = s.items
    from (
      select count(*)::integer                                        as cnt,
             coalesce(sum(round(coalesce(est_price, 0) * 0.1)), 0)::integer as commission,
             coalesce(sum(delivery_fee), 0)::integer                  as delivery,
             coalesce(sum(est_price), 0)::integer                     as items
        from public.requests
       where order_id = v_order
    ) s
   where o.id = v_order;

  delete from public.cart_items where user_id = v_uid;

  return v_order;
end;
$$;


-- -------------------------------------------------------------
-- 9. 손님 직접 취소 ("접수" 단계에서만)
-- -------------------------------------------------------------
create function public.cancel_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception '로그인이 필요해요.';
  end if;

  if exists (
    select 1 from public.requests
     where order_id = p_order
       and user_id  = auth.uid()
       and status not in ('received', 'cancelled')
  ) then
    raise exception '이미 러너가 움직이고 있어서 직접 취소할 수 없어요. 문의로 연락해 주세요.';
  end if;

  update public.requests
     set status = 'cancelled'
   where order_id = p_order
     and user_id  = auth.uid()
     and status   = 'received';

  if not found then
    raise exception '취소할 신청을 찾지 못했어요.';
  end if;
end;
$$;


-- -------------------------------------------------------------
-- 10. 권한 (RLS) — 모두 "내 것만"
-- -------------------------------------------------------------
alter table public.profiles   enable row level security;
alter table public.addresses  enable row level security;
alter table public.wishes     enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders     enable row level security;

revoke all on public.profiles, public.addresses, public.wishes,
              public.cart_items, public.orders
  from anon, authenticated;

-- 회원 정보: 읽기, 이름·연락처 수정
grant select on public.profiles to authenticated;
grant update (name, phone) on public.profiles to authenticated;
create policy "내 정보 읽기" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "내 정보 수정" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 배송지
grant select, delete on public.addresses to authenticated;
grant insert (label, address, is_default) on public.addresses to authenticated;
grant update (label, address, is_default) on public.addresses to authenticated;
create policy "내 배송지 읽기" on public.addresses
  for select to authenticated using (user_id = (select auth.uid()));
create policy "내 배송지 추가" on public.addresses
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "내 배송지 수정" on public.addresses
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "내 배송지 삭제" on public.addresses
  for delete to authenticated using (user_id = (select auth.uid()));

-- 찜
grant select, delete on public.wishes to authenticated;
grant insert (popup_id) on public.wishes to authenticated;
create policy "내 찜 읽기" on public.wishes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "내 찜 추가" on public.wishes
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "내 찜 삭제" on public.wishes
  for delete to authenticated using (user_id = (select auth.uid()));

-- 장바구니
grant select, delete on public.cart_items to authenticated;
grant insert (popup_id, items, est_price, visit_date) on public.cart_items to authenticated;
grant update (items, est_price, visit_date) on public.cart_items to authenticated;
create policy "내 장바구니 읽기" on public.cart_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy "내 장바구니 담기" on public.cart_items
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.popups p where p.id = popup_id and p.is_published)
  );
create policy "내 장바구니 수정" on public.cart_items
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "내 장바구니 삭제" on public.cart_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- 주문: 읽기만 (만들기는 place_order 로만)
grant select on public.orders to authenticated;
create policy "내 주문 읽기" on public.orders
  for select to authenticated using (user_id = (select auth.uid()));

-- 신청서: 내 것만 읽기 (운영자 메모 memo 칸은 안 보임)
grant select (id, created_at, popup_id, items, est_price, delivery, name, phone,
              address, status, user_id, order_id, visit_date, delivery_fee)
  on public.requests to authenticated;
create policy "내 신청 읽기" on public.requests
  for select to authenticated using (user_id = (select auth.uid()));

-- 함수 실행 권한: 로그인한 사람만
revoke execute on function public.place_order(text, text, text, text) from public, anon;
revoke execute on function public.cancel_order(uuid)                  from public, anon;
grant  execute on function public.place_order(text, text, text, text) to authenticated;
grant  execute on function public.cancel_order(uuid)                  to authenticated;

-- 트리거용 함수는 직접 부를 일이 없으므로 막아 둠
revoke execute on function public.handle_new_user()          from public, anon, authenticated;
revoke execute on function public.bump_popup_request_count() from public, anon, authenticated;
