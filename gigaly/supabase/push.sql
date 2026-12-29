-- Apply after schema.sql. Existing Gigaly data is unaffected.
begin;

create table if not exists public.push_devices (
  id integer generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 2048),
  p256dh text not null,
  auth text not null,
  vapid_key text not null
);
create index if not exists push_devices_vapid_id on public.push_devices(vapid_key, id);

create table if not exists public.push_messages (
  id uuid primary key,
  admin_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 1 and 60),
  body text not null check (length(body) between 1 and 200),
  image text,
  vapid_key text not null,
  last_device integer not null default 0,
  cursor integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.push_devices enable row level security;
alter table public.push_messages enable row level security;
revoke all on public.push_devices, public.push_messages from public, anon, authenticated;
grant select, insert, update, delete on public.push_devices, public.push_messages to service_role;
grant usage on sequence public.push_devices_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gigaly-push', 'gigaly-push', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

commit;
