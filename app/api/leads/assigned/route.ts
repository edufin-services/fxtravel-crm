import { NextRequest, NextResponse } from "next/server";
import { getAssignedLeadsByOwner } from "@/lib/db";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let leads = await getAssignedLeadsByOwner(session.userId);

  const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase();
  if (q) {
    leads = leads.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        (l.phone && l.phone.includes(q)) ||
        (l.email && l.email.toLowerCase().includes(q)) ||
        (l.city && l.city.toLowerCase().includes(q)) ||
        (l.adName && l.adName.toLowerCase().includes(q)) ||
        (l.adsetName && l.adsetName.toLowerCase().includes(q)) ||
        (l.campaignName && l.campaignName.toLowerCase().includes(q))
    );
  }

  return NextResponse.json({ leads });
}
