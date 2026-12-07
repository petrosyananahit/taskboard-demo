import { useState, type FormEvent } from "react";
import { LIMITS, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, type NewTask as Input, type ProjectData, type Status } from "../shared/types";
import { closeDialog, Dialog, DialogHeader, ErrorNote } from "./ui";

export function NewTask({ data, status, onCreate, onClose }: { data: ProjectData; status: Status; onCreate: (input: Input) => Promise<unknown>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    if (!text("title")) return setError("Enter the title.");
    setBusy(true);
    setError("");
    try {
      await onCreate({ title: text("title"), description: text("description"), status, priority: text("priority") as Input["priority"], assigneeId: text("person") || null, dueDate: text("due") || null });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title="New task" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <DialogHeader title={status === "todo" ? "New task" : `New task in ${STATUS_LABEL[status]}`} />
        <label className="label" htmlFor="new-title">Title</label>
        <input id="new-title" name="title" autoFocus maxLength={LIMITS.title} className="field h-11" />
        <label className="label mt-4" htmlFor="new-description">Description</label>
        <textarea id="new-description" name="description" rows={3} maxLength={LIMITS.description} className="field min-h-24 py-2.5" />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="new-priority">Priority</label><select id="new-priority" name="priority" defaultValue="medium" className="field h-11 px-2">{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select></div>
          <div><label className="label" htmlFor="new-person">Person</label><select id="new-person" name="person" className="field h-11 px-2"><option value="">Not assigned</option>{data.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
          <div className="min-w-0"><label className="label" htmlFor="new-due">Due date</label><input id="new-due" name="due" type="date" className="field h-11 px-2" /></div>
        </div>
        {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={closeDialog} className="btn-quiet">Cancel</button>
          <button disabled={busy} className="btn-main">Add task</button>
        </div>
      </form>
    </Dialog>
  );
}
