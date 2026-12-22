import { redirect } from "next/navigation";
import { getTeamLeads } from "@/lib/db";
import { getSession } from "@/lib/session";
import TeamLeadsClient from "./TeamLeadsClient";

export const dynamic = "force-dynamic";

export default async function TeamLeadsPage() {
  const session = await getSession();
  const team = session?.userId ? await getTeamLeads(session.userId) : null;
  if (!team) redirect("/dashboard");

  return <TeamLeadsClient members={team.members} leads={JSON.parse(JSON.stringify(team.leads))} />;
}
