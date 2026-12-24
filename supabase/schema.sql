-- =========================================================
-- Supabase Schema for "ราตรีแห่งคำอวยพร" (Private Wish Tree)
-- =========================================================
-- Privacy Guarantee:
--   • ผู้ใช้ทั่วไปสามารถ "เพิ่ม" คำอวยพรใหม่ได้ (INSERT)
--   • ไม่มีใครสามารถ "อ่าน" ข้อความหรือชื่อของคนอื่นได้ (REVOKE SELECT + NO public SELECT policy)
--   • หน้าเว็บจะเรียกฟังก์ชัน get_wish_counts() เพื่อดึงเฉพาะ "จำนวนคน" เท่านั้น

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('christmas', 'newyear')),
  sender_name text not null default '' check (char_length(sender_name) <= 40),
  message text not null check (char_length(message) between 1 and 280),
  created_at timestamptz not null default now()
);

alter table public.wishes enable row level security;

revoke select on public.wishes from anon, authenticated;
grant insert on public.wishes to anon, authenticated;

drop policy if exists "Allow anonymous wish insert" on public.wishes;
create policy "Allow anonymous wish insert"
  on public.wishes
  for insert
  to anon, authenticated
  with check (
    mode in ('christmas', 'newyear')
    and char_length(message) between 1 and 280
    and char_length(sender_name) <= 40
  );

create or replace function public.get_wish_counts()
returns table (
  total bigint,
  christmas_count bigint,
  newyear_count bigint
)
language sql
security definer
set search_path = public
as $$
  select
    count(*)::bigint as total,
    count(*) filter (where mode = 'christmas')::bigint as christmas_count,
    count(*) filter (where mode = 'newyear')::bigint as newyear_count
  from public.wishes;
$$;

revoke execute on function public.get_wish_counts() from public;
grant execute on function public.get_wish_counts() to anon, authenticated;
