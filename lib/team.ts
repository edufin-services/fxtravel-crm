// Who is in a team leader's team. Pure, so it can be tested without a database.
type Member = { id: string; name?: string; email?: string; branchId?: string };

// Accounts made before branches have none; the admin Users screen shows them under this same branch.
export function branchIdOf(u: Member): string {
  if (u.branchId) return u.branchId;
  return `${u.email ?? ""} ${u.name ?? ""}`.toLowerCase().includes("mouparna") ? "br-kolkata-01" : "br-delhi-01";
}

/** Everyone else in the same branch as `leader`. */
export function teamOf<T extends Member>(leader: Member, users: T[]): T[] {
  return users.filter((u) => u.id !== leader.id && branchIdOf(u) === branchIdOf(leader));
}
