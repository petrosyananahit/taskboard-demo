import { useEffect, useState, type FormEvent } from "react";
import { LIMITS, ROLE_LABEL, type InviteInfo, type Session } from "../shared/types";
import { call } from "./api";
import { go } from "./router";
import { ErrorNote } from "./ui";

const Logo = () => <p className="flex items-center gap-2.5 font-semibold"><img src="/favicon.svg" alt="" className="size-8" /> Taskboard</p>;
const GoogleButton = ({ next, main }: { next: string; main?: boolean }) => <a href={`/api/google?next=${encodeURIComponent(next)}`} className={`${main ? "btn-main" : "btn-quiet"} h-12 px-6`}>Sign in with Google</a>;

export function Start({ session, reload, googleFailed }: { session: Session; reload: () => Promise<void>; googleFailed: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(googleFailed ? "Google sign-in did not work. Try again." : "");
  const demo = async () => {
    setBusy(true);
    setError("");
    try {
      const { projectId } = await call<{ projectId: string }>("POST", "/demo");
      await reload();
      go(`/p/${projectId}/board`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-5 py-12">
      <Logo />
      <div>
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Plan the work, see it move, and ask what is late</h1>
        <p className="mt-4 text-lg text-muted text-pretty">A board, a timeline and sprints for a small team and its clients. Changes appear for everyone at once, and the AI assistant suggests plans that you approve.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button onClick={() => void demo()} disabled={busy} className="btn-main h-12 px-6">{busy ? "Preparing your team…" : "Try the demo"}</button>
        {session.googleSignIn && <GoogleButton next="/" />}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-sm text-muted">The demo needs no account. You get a private team with sample data, deleted after 3 days.</p>
    </main>
  );
}

export function Join({ token, session, reload }: { token: string; session: Session; reload: () => Promise<void> }) {
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    call<InviteInfo>("GET", `/invites/${token}`).then(setInvite, (e: Error) => setError(e.message));
  }, [token]);

  const join = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    try {
      const { projectId } = await call<{ projectId: string | null }>("POST", `/invites/${token}`, { name: new FormData(e.currentTarget).get("name") ?? "" });
      await reload();
      go(projectId ? `/p/${projectId}/board` : "/", true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const needsGoogle = invite && !session.user && !invite.isDemo;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-12">
      <Logo />
      {invite && (
        <>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Join {invite.team}</h1>
            <p className="mt-2 text-muted">You are invited as a {ROLE_LABEL[invite.role].toLowerCase()}. {invite.role === "client" ? "You can see the project and write comments." : "You can create and change tasks."}</p>
          </div>
          {needsGoogle ? (
            session.googleSignIn ? <GoogleButton next={`/join/${token}`} main /> : <ErrorNote>This team needs Google sign-in, and it is not set up yet.</ErrorNote>
          ) : (
            <form onSubmit={(e) => void join(e)} className="space-y-4">
              {session.user ? <p className="text-sm">You join as <strong>{session.user.name}</strong>.</p> : (
                <div>
                  <label htmlFor="name" className="label">Your name</label>
                  <input id="name" name="name" autoFocus autoComplete="name" maxLength={LIMITS.name} className="field h-12" />
                </div>
              )}
              <button className="btn-main h-12 px-6">{invite.joined ? "Open the project" : "Join the team"}</button>
            </form>
          )}
        </>
      )}
      {error && <ErrorNote action={invite ? undefined : { label: "Go to the start page", run: () => go("/") }}>{error}</ErrorNote>}
    </main>
  );
}
