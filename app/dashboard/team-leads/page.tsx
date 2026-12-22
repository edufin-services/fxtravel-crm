import { redirect } from "next/navigation";
import { getUserById } from "@/lib/db";
import { getSession } from "@/lib/session";
import LeadsPage from "../leads/page";

export const dynamic = "force-dynamic";

// The Leads screen itself; it switches to the team's leads on this path.
export default async function TeamLeadsPage() {
  const session = await getSession();
  const user = session?.userId ? await getUserById(session.userId) : null;
  if (!user?.isTeamLeader) redirect("/dashboard");

  return <LeadsPage />;
}
