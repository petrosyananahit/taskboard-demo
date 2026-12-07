import { describe, expect, it } from "vitest";
import type { ProjectData, Task } from "../shared/types";
import { answerText, readAnswer, systemPrompt } from "../worker/assistant";

const task = (number: number, extra: Partial<Task> = {}): Task => ({
  id: `t${number}`, number, title: `Task ${number}`, description: "", status: "todo", priority: "medium", assigneeId: null, sprintId: null, startDate: null, dueDate: null,
  completedOn: null, estimate: null, position: number, labelIds: [], blockedBy: [], subtasks: [], comments: 0, logged: 0, ...extra,
});
const data: ProjectData = {
  today: "2026-03-02", teamId: "x", role: "owner", project: { id: "p", key: "HC", name: "Harbor", goal: "" },
  members: [{ id: "u1", name: "Jonas", role: "member" }, { id: "u2", name: "Carla", role: "client" }],
  labels: [{ id: "l1", name: "Bug", color: "rose" }], sprints: [], views: [],
  tasks: [task(1, { assigneeId: "u1", dueDate: "2026-03-01" }), task(2, { blockedBy: ["t1"] })],
};
const read = (value: unknown, canEdit = true) => readAnswer(typeof value === "string" ? value : JSON.stringify(value), data, canEdit);

describe("AI answers", () => {
  it("turns names and keys into real changes and shows them in words", () => {
    const answer = read({ reply: "Moved.", actions: [{ type: "update", task: "hc-1", dueDate: "2026-03-06" }, { type: "create", title: "Plan", assignee: "jonas", labels: ["bug", "unknown"], subtasks: ["A", "B"] }] });
    expect(answer.proposals[0]).toEqual({ kind: "update", taskId: "t1", patch: { dueDate: "2026-03-06" }, lines: ["due date: 2026-03-01 → 2026-03-06"] });
    expect(answer.proposals[1]).toMatchObject({ kind: "create", input: { title: "Plan", assigneeId: "u1", labelIds: ["l1"], subtasks: ["A", "B"] }, lines: ["person: Jonas", "labels: Bug", "- A", "- B"] });
  });
  it("leaves out what breaks a rule and keeps the rest", () => {
    const answer = read({ reply: "", actions: [{ type: "update", task: "HC-2", status: "done" }, { type: "update", task: "HC-99", status: "done" }, { type: "update", task: "HC-1", assignee: "Carla" }, { type: "delete", task: "HC-1" }, { type: "update", task: "HC-1", dueDate: "Friday" }, { type: "update", task: "HC-1", status: "doing" }] });
    expect(answer.proposals).toHaveLength(1);
    expect(answer.skipped).toHaveLength(5);
  });
  it("knows that finishing the blocker first makes the second change possible", () => {
    expect(read({ reply: "ok", actions: [{ type: "update", task: "HC-1", status: "done" }, { type: "update", task: "HC-2", status: "done" }] }).proposals).toHaveLength(2);
  });
  it("gives clients no changes, whatever the model says", () => {
    expect(read({ reply: "ok", actions: [{ type: "create", title: "x" }] }, false).proposals).toEqual([]);
    expect(systemPrompt(data, false, "Carla")).not.toContain('"type": "create"');
  });
  it("writes out the dates of this and next week", () => {
    const prompt = (today: string) => systemPrompt({ ...data, today }, true, "Jonas");
    for (const today of ["2026-03-02", "2026-03-06"]) expect(prompt(today)).toContain("The end of this week is Friday 2026-03-06. Next week is Monday 2026-03-09 to Friday 2026-03-13.");
    for (const today of ["2026-03-07", "2026-03-08"]) expect(prompt(today)).toContain("The end of this week is Sunday 2026-03-08. Next week is Monday 2026-03-09 to Friday 2026-03-13.");
  });
  it("reads JSON inside other text and plain text, but not half an answer", () => {
    expect(read('```json\n{"reply":"Hi","actions":[]}\n```').reply).toBe("Hi");
    expect(read("Just text").reply).toBe("Just text");
    expect(() => read('{"reply":"Hi","act')).toThrow();
    expect(() => read("")).toThrow();
  });
  it("reads both answer shapes of Workers AI", () => {
    expect([answerText({ response: "a" }), answerText({ choices: [{ message: { content: "b" } }] }), answerText({ response: { reply: "c" } }), answerText(null)]).toEqual(["a", "b", '{"reply":"c"}', ""]);
  });
});
