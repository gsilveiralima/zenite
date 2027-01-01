create table if not exists voice_lines (
  id          text primary key,
  feed        text not null,
  day         text not null,
  file        text not null,
  transcript  text not null,
  portuguese  text not null,
  created_at  timestamptz not null default now()
);

create index if not exists voice_lines_day_idx on voice_lines (feed, day);
