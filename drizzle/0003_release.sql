create index comments_branches on comments(post_id,parent_id,created_at,id);
create index comments_parent on comments(parent_id);
create index feed_hot on posts(pinned desc,hot_rank desc,created_at desc,id desc) where status='published';
create index feed_new on posts(pinned desc,created_at desc,id desc) where status='published';
create index feed_best on posts(pinned desc,wilson_lower desc,created_at desc,id desc) where status='published';
create index comments_body on comments using gin(content gin_trgm_ops) where not is_deleted and not is_spoiler and status='published';
create index reports_target on reports(target_id,state);
create index uploads_age on uploads(created_at);
create index sessions_expiry on sessions(expires);
create index snapshots_age on provider_snapshots(fetched_at);
create unique index media_key on post_media(storage_key);
create or replace function prevent_audit_rewrite() returns trigger language plpgsql as $$
begin
if tg_op='UPDATE' and new.ip_hash is null and old.created_at<now()-interval '30 days' and (to_jsonb(new)-'ip_hash')=(to_jsonb(old)-'ip_hash') then return new;end if;
raise exception 'Audit entries cannot be rewritten';
end $$;
create trigger preserve_audit before update or delete on audit_log for each row execute function prevent_audit_rewrite();
