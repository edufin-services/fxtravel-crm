import { NextResponse } from "next/server";
import { getTeamLeads } from "@/lib/db";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Read-only: the other members' leads of the signed-in team leader's branch. Editing them stays with their owners.
export async function GET() {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const team = await getTeamLeads(session.userId);
  return NextResponse.json(team ? { isTeamLeader: true, ...team } : { isTeamLeader: false, members: [], leads: [] });
}
