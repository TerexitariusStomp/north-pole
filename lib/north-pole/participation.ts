import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

export async function campOptedIn(cycleId: string, memberId: string): Promise<boolean> {
  const result = await getDb().execute(sql`
    SELECT opted_in AS "optedIn"
    FROM cycle_camp_participation
    WHERE cycle_id=${cycleId} AND member_id=${memberId}
    LIMIT 1`);
  return result.rows[0]?.optedIn === true || result.rows[0]?.optedIn === 1;
}
