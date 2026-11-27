-- LMS & Community (development note §7): question threads can be marked answered, moderators can close a thread,
-- and members can report content for moderator review. Additive only.
alter table posts add column answered boolean not null default false;
alter table posts add column closed boolean not null default false;

create table post_reports (
  id varchar(40) primary key,
  post_id varchar(40) not null references posts(id) on delete cascade,
  reporter_id varchar(40) not null references users(id) on delete cascade,
  org_id varchar(40) not null,
  reason varchar(500),
  created_at timestamp not null default current_timestamp,
  resolved_at timestamp,
  resolved_by varchar(40)
);
create index idx_post_reports_post on post_reports(post_id);
create index idx_post_reports_org on post_reports(org_id);
