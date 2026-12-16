import type { Actor } from "../model/actor.ts";
import {
  assertChangeEntry,
  isEdit,
  type ChangeEntry,
  type ChangeEntity,
} from "../model/change-log.ts";
import type { Env } from "./auth.ts";

const INSERT_CHANGE =
  "insert into change_log (entity, entity_id, field, before, after, reason, actor_id, at) " +
  "values (?, ?, ?, ?, ?, ?, ?, ?)";

const SELECT_CHANGES =
  "select c.entity, c.field, c.before, c.after, c.reason, c.at, c.actor_id as actorId, u.name as actorName " +
  'from change_log c left join "user" u on u.id = c.actor_id ' +
  "where c.entity = ? and c.entity_id = ? order by c.id desc limit ?";

export type ChangeRecord = {
  actorId: string;
  actorName: string | null;
  entity: ChangeEntity;
  field: string;
  before: string | null;
  after: string | null;
  reason?: string | null;
  at: number;
};

export async function listChanges(
  env: Env,
  entity: ChangeEntity,
  entityId: string,
  limit = 20,
): Promise<ChangeRecord[]> {
  const result = await env.DB.prepare(SELECT_CHANGES)
    .bind(entity, entityId, limit)
    .all<ChangeRecord>();
  return result.results ?? [];
}

export function prepareChangeStatement(
  env: Env,
  actorId: string,
  entry: ChangeEntry,
  atSec: number = Math.floor(Date.now() / 1000),
): ReturnType<Env["DB"]["prepare"]> {
  const change = assertChangeEntry(entry);
  return env.DB.prepare(INSERT_CHANGE).bind(
    change.entity,
    change.entityId,
    change.field,
    change.before,
    change.after,
    change.reason,
    actorId,
    atSec,
  );
}

export async function recordChange(
  env: Env,
  actor: Actor | null,
  entry: ChangeEntry,
  at = new Date(),
): Promise<{ id: number } | null> {
  if (!actor || actor.userId.trim() === "") return null;
  const change = assertChangeEntry(entry);
  if (!isEdit(change)) return null;
  const result = await prepareChangeStatement(
    env,
    actor.userId,
    change,
    Math.floor(at.getTime() / 1000),
  ).run();
  const id = Number(result.meta.last_row_id ?? 0);
  if (id === 0) throw new Error("change_log stored no row");
  return { id };
}

export function recordFields(
  env: Env,
  actor: Actor,
  entity: ChangeEntity,
  entityId: string,
  changes: { field: string; before: string | null; after: string | null }[],
  reason?: string | null,
): Promise<unknown> {
  return Promise.all(
    changes.map((change) =>
      recordChange(env, actor, {
        entity,
        entityId,
        field: change.field,
        before: change.before,
        after: change.after,
        ...(reason === undefined || reason === null || reason === ""
          ? {}
          : { reason }),
      }),
    ),
  );
}
