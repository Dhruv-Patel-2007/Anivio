// Limit each level independently. Each parent's visible replies must form
// a prefix of its branch page so the continuation can skip exactly that prefix.
export const threadPageSize = 50;

function replies(parentLevel: string) {
  return `select child.*
    from ${parentLevel} parent
    cross join lateral (
      select id,parent_id,depth,created_at from comments
      where post_id=$1 and parent_id=parent.id
      order by created_at,id limit ${threadPageSize}
    ) child
    order by child.parent_id,child.created_at,child.id limit ${threadPageSize}`;
}

export const threadQuery = `
with roots as (
  select id,parent_id,depth,created_at from comments
  where post_id=$1 and (parent_id=$2::uuid or ($2 is null and parent_id is null))
  order by created_at,id limit ${threadPageSize + 1} offset $3
), first_level as (
  select * from roots order by created_at,id limit ${threadPageSize}
), second_level as (${replies("first_level")}),
third_level as (${replies("second_level")}),
page as (
  select * from first_level union all select * from second_level
  union all select * from third_level
)
select c.id,c.parent_id,c.depth,v.username,v.author_id,v.score,v.is_spoiler,
  case when not v.is_spoiler then v.content end body,
  (select count(*)>${threadPageSize} from roots) more,
  exists(select 1 from comments child where child.post_id=$1 and child.parent_id=c.id
    and not exists(select 1 from page shown where shown.id=child.id)) deeper
from page c
-- A primary-key lookup keeps the moderation view scoped to this page.
left join lateral (
  select username,author_id,score,is_spoiler,content
  from visible_comments where id=c.id and post_id=$1 limit 1
) v on true
-- Siblings keep the branch cursor order. A same-time reply must follow its parent.
order by c.created_at,c.depth,c.id`;
