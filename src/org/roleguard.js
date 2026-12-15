// Remediation 12 (review F-14, R-D8): a result a model produced is stored only while the member who asked still has the
// role the route requires. Each such write carries roleGuard() in its own WHERE clause (the same statement, so there is
// no gap between the check and the write); afterwards stillAllowed() tells a member who lost the role that nothing was
// stored (403 role_changed). The role is read again at the write, not taken from the start of the request.
import { HttpError } from "./http.js";

const ROLES_AT_LEAST = { viewer: "('viewer', 'editor', 'owner')", editor: "('editor', 'owner')", owner: "('owner')" };
export const roleGuard = (orgId, userId, min = "editor") => ({
  sql: `EXISTS (SELECT 1 FROM org_members WHERE org_id = ? AND user_id = ? AND role IN ${ROLES_AT_LEAST[min]})`,
  args: [orgId, userId],
});
export async function stillAllowed(db, orgId, userId, min = "editor") {
  const r = await db.prepare(`SELECT 1 AS x FROM org_members WHERE org_id = ? AND user_id = ? AND role IN ${ROLES_AT_LEAST[min]}`).bind(orgId, userId).first();
  if (!r) throw new HttpError(403, "role_changed");
}
