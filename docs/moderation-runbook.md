# Moderation runbook

Reports target a `user`, `capsule`, or `piece`. Review the open queue in
Supabase Studio; treat `self_harm_concern` as the highest priority.

```sql
select r.id, r.created_at, r.target_type, r.target_id, r.reason, r.details,
       p.username as reporter
from reports r
left join profiles p on p.id = r.reporter_id
where r.status = 'open'
order by r.created_at;
```

Inspect a target:

```sql
select c.*, p.username
from capsules c join profiles p on p.id = c.user_id
where c.id = :target_id;

select pc.*, ip.asset_id, va.storage_path, va.origin_type, p.username
from pieces pc
join image_pieces ip on ip.piece_id = pc.id
join visual_assets va on va.id = ip.asset_id
join profiles p on p.id = pc.user_id
where pc.id = :target_id;

select * from profiles where id = :target_id;
```

Remove a Capsule or Piece from public access:

```sql
update capsules set status = 'removed' where id = :target_id;
update pieces set status = 'removed' where id = :target_id;
```

Restore only after review:

```sql
update capsules set status = 'active' where id = :target_id;
update pieces set status = 'active' where id = :target_id;
```

Close the report:

```sql
update reports
set status = 'actioned', reviewed_at = now()
where id = :report_id;
```

Use `dismissed` when there is no violation and `reviewed` when investigation
remains open. Account suspension and administrative deletion happen through
Supabase Auth. Self-service deletion uses the `delete-account` edge function.

Only set `verification_level = 'admin_verified'` after independently verifying
the provenance claim.
