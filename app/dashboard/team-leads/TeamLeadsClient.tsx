"use client";

import { useState } from "react";
import type { Lead } from "@/lib/db";
import { STAGES } from "@/lib/constants";

const input = "rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 outline-none focus:border-emerald-500";

export default function TeamLeadsClient({ members, leads }: { members: { id: string; name: string }[]; leads: Lead[] }) {
  const [q, setQ] = useState("");
  const [member, setMember] = useState("");
  const [stage, setStage] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const names = new Map(members.map((m) => [m.id, m.name]));
  const term = q.trim().toLowerCase();
  const shown = leads.filter(
    (l) =>
      (!member || l.ownerId === member) &&
      (!stage || l.stage === stage) &&
      (!term || [l.name, l.phone, l.email, l.city].some((v) => v?.toLowerCase().includes(term)))
  );

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-bold text-zinc-900">Team Leads</h1>
        <p className="text-xs text-zinc-500">
          {shown.length} of {leads.length} leads from {members.length} team {members.length === 1 ? "member" : "members"} · view only
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <input aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email or city" className={`${input} min-w-60 flex-1`} />
        <select aria-label="Team member" value={member} onChange={(e) => setMember(e.target.value)} className={input}>
          <option value="">All members</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)} className={input}>
          <option value="">All stages</option>
          {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-200/80 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            <tr>{["Lead", "Phone", "Stage", "Member", "Channel", "Added"].map((h) => <th key={h} className="px-4 py-2.5">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((l) => (
              <Row key={l.id} lead={l} owner={names.get(l.ownerId) ?? ""} open={openId === l.id} onToggle={() => setOpenId(openId === l.id ? null : l.id)} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-4 py-8 text-center text-sm text-zinc-400">No leads to show.</p>}
      </div>
    </div>
  );
}

function Row({ lead, owner, open, onToggle }: { lead: Lead; owner: string; open: boolean; onToggle: () => void }) {
  const details = [
    ["Email", lead.email],
    ["City", lead.city],
    ["Services", lead.services?.join(", ")],
    ["Revenue", lead.value ? `₹${lead.value.toLocaleString("en-IN")}` : ""],
    ["Ad", lead.adName],
    ["Form answers", lead.formNotes],
    ["Notes", lead.notes],
  ].filter(([, v]) => v);

  return (
    <>
      <tr className="cursor-pointer border-t border-zinc-100 hover:bg-zinc-50/60" onClick={onToggle}>
        <td className="px-4 py-2.5 font-semibold text-zinc-900">
          <button type="button" aria-expanded={open} className="text-left">{lead.name}</button>
        </td>
        <td className="px-4 py-2.5 text-zinc-600">{lead.phone || "—"}</td>
        <td className="px-4 py-2.5"><span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-700">{lead.stage}</span></td>
        <td className="px-4 py-2.5 text-zinc-700">{owner}</td>
        <td className="px-4 py-2.5 text-zinc-500">{lead.channel}</td>
        <td className="px-4 py-2.5 text-xs text-zinc-400">{new Date(lead.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
      </tr>
      {open && (
        <tr className="bg-zinc-50/70">
          <td colSpan={6} className="px-4 py-3">
            {details.length === 0 && <p className="text-xs text-zinc-400">No other details.</p>}
            <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="font-semibold uppercase tracking-wide text-zinc-400">{k}</dt>
                  <dd className="whitespace-pre-wrap text-zinc-700">{v}</dd>
                </div>
              ))}
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}
