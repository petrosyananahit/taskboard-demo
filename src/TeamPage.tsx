import { useCallback, useEffect, useState, type FormEvent } from "react";
import { LIMITS, ROLE_LABEL, ROLES, type Role, type Team, type TeamDetail } from "../shared/types";
import { call } from "./api";
import { go } from "./router";
import { Avatar, ErrorNote } from "./ui";

const CAN: Record<"member" | "client", string> = { member: "Can create and change tasks", client: "Can only view and comment" };

export function TeamPage({ team, userId, reload }: { team: Team; userId: string; reload: () => Promise<void> }) {
  const [detail, setDetail] = useState<TeamDetail | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const owner = team.role === "owner";
  const load = useCallback(async () => setDetail(await call<TeamDetail>("GET", `/teams/${team.id}`)), [team.id]);
  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => void run(load), [load]);

  const link = (token: string) => `${location.origin}/join/${token}`;
  const createProject = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      const project = await call<{ id: string }>("POST", `/teams/${team.id}/projects`, { name: form.get("name"), goal: form.get("goal") });
      await reload();
      go(`/p/${project.id}/board`);
    });
  };
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{team.name}</h1>
      {error && <ErrorNote>{error}</ErrorNote>}
      <section className="card p-5">
        <h2 className="font-semibold">People</h2>
        <ul className="mt-3 divide-y divide-line">
          {detail?.members.map((m) => (
            <li key={m.id} className="flex min-h-14 flex-wrap items-center gap-3 py-2 text-sm">
              <Avatar name={m.name} />
              <span className="flex-1 font-semibold">{m.name}{m.id === userId && <span className="font-normal text-muted"> (you)</span>}</span>
              {owner ? (
                <select aria-label={`Role of ${m.name}`} value={m.role} onChange={(e) => void run(async () => { await call("PATCH", `/teams/${team.id}/members/${m.id}`, { role: e.target.value as Role }); await load(); await reload(); })} className="h-10 rounded-lg border border-control bg-surface px-2">
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              ) : <span className="text-muted">{ROLE_LABEL[m.role]}</span>}
              {(owner || m.id === userId) && (
                <button onClick={() => confirm(m.id === userId ? `Leave ${team.name}?` : `Remove ${m.name} from the team? Their tasks stay, without a person.`) && void run(async () => { await call("DELETE", `/teams/${team.id}/members/${m.id}`); await reload(); if (m.id === userId) go("/"); else await load(); })} className="btn w-16 justify-end px-0 text-alert hover:underline">
                  {m.id === userId ? "Leave" : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {owner && (
        <section className="card p-5">
          <h2 className="font-semibold">Invite with a link</h2>
          <p className="mt-1 text-sm text-pretty text-muted">Anyone with the link can join for 7 days. A new link stops the old one.{team.isDemo && " Open it in another browser to see live updates."}</p>
          <ul className="mt-3 space-y-4">
            {(["member", "client"] as const).map((role) => {
              const invite = detail?.invites.find((i) => i.role === role);
              return (
                <li key={role} className="text-sm">
                  <p><span className="font-semibold">{ROLE_LABEL[role]}</span> <span className="text-muted">{CAN[role]}</span></p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {invite && (
                      <>
                        <input readOnly aria-label={`${ROLE_LABEL[role]} invite link`} value={link(invite.token)} onFocus={(e) => e.target.select()} className="field h-10 min-w-40 flex-1 text-ellipsis" />
                        <button onClick={() => void navigator.clipboard.writeText(link(invite.token)).then(() => setCopied(role), () => setError("The link was not copied. Select it and copy it yourself."))} className="btn-main">{copied === role ? "Copied" : "Copy"}</button>
                      </>
                    )}
                    <button onClick={() => void run(async () => { await call("POST", `/teams/${team.id}/invites`, { role }); setCopied(""); await load(); })} className="btn-quiet">{invite ? "New link" : "Create link"}</button>
                    {invite && <button onClick={() => void run(async () => { await call("DELETE", `/teams/${team.id}/invites/${invite.token}`); await load(); })} className="btn pr-0 pl-2 text-alert hover:underline">Turn off</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {owner && (
        <section className="card p-5">
          <h2 className="font-semibold">New project</h2>
          <form onSubmit={createProject} className="mt-3 grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="project-name">Name</label><input id="project-name" name="name" maxLength={LIMITS.name} className="field h-11" /></div>
            <div><label className="label" htmlFor="project-goal">Goal</label><input id="project-goal" name="goal" maxLength={200} className="field h-11" /></div>
            <div><button className="btn-quiet">Create project</button></div>
          </form>
        </section>
      )}
    </main>
  );
}
