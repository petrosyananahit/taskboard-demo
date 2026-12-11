import { describe, expect, it } from "vitest";
import { parseChat, parseNewTask, parsePatch } from "../shared/parse";
import { changeTask, describeChanges, formatMinutes, makesCircle, matches, parseMinutes, positionFor, reschedule, searchTasks, type ProjectState } from "../shared/rules";
import { getBurndown, getRisks, getStats } from "../shared/stats";
import { NO_FILTERS, type Task } from "../shared/types";

const TODAY = "2026-03-02";
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id, number: Number(id.slice(1)), title: `Task ${id}`, description: "", status: "todo", priority: "medium", assigneeId: null, sprintId: null,
  startDate: null, dueDate: null, completedOn: null, estimate: null, position: Number(id.slice(1)), labelIds: [], blockedBy: [], subtasks: [], comments: 0, logged: 0, ...extra,
});
const state = (tasks: Task[]): ProjectState => ({
  tasks,
  people: [{ id: "u1", name: "Maya" }, { id: "u2", name: "Leo" }],
  labels: [{ id: "l1", name: "Bug", color: "rose" }],
  sprints: [{ id: "s1", name: "Sprint 1", startDate: TODAY, endDate: "2026-03-15" }],
});

describe("blocked by", () => {
  const a = task("t1");
  const b = task("t2", { blockedBy: ["t1"] });
  const c = task("t3", { blockedBy: ["t2"] });
  it("does not let a blocked task be finished", () => {
    expect(() => changeTask(state([a, b]), b, { status: "done" }, TODAY)).toThrow("Task t1");
    const done = { ...a, status: "done" as const };
    expect(changeTask(state([done, b]), b, { status: "done" }, TODAY)).toMatchObject({ status: "done", completedOn: TODAY });
  });
  it("does not let tasks wait for each other, also through others", () => {
    expect(makesCircle([a, b, c], "t1", ["t3"])).toBe(true);
    expect(makesCircle([a, b, c], "t3", ["t1"])).toBe(false);
    expect(() => changeTask(state([a, b, c]), a, { blockedBy: ["t3"] }, TODAY)).toThrow("wait for each other");
    expect(() => changeTask(state([a]), a, { blockedBy: ["t1"] }, TODAY)).toThrow();
  });
});

describe("changing a task", () => {
  it("refuses people, labels, sprints and tasks from other projects", () => {
    for (const patch of [{ assigneeId: "x" }, { labelIds: ["x"] }, { sprintId: "x" }, { blockedBy: ["x"] }]) expect(() => changeTask(state([task("t1")]), task("t1"), patch, TODAY)).toThrow();
  });
  it("keeps the completion day when a finished task is edited, and clears it when reopened", () => {
    const done = task("t1", { status: "done", completedOn: "2026-02-20" });
    expect(changeTask(state([done]), done, { title: "New" }, TODAY).completedOn).toBe("2026-02-20");
    expect(changeTask(state([done]), done, { status: "doing" }, TODAY).completedOn).toBeNull();
  });
  it("refuses a start after the due date", () => {
    expect(() => changeTask(state([task("t1")]), task("t1"), { startDate: "2026-03-05", dueDate: "2026-03-04" }, TODAY)).toThrow("start date");
  });
  it("writes only what changed to the history, with names", () => {
    const before = task("t1");
    const after = { ...before, assigneeId: "u1", labelIds: ["l1"], description: "long text" };
    expect(describeChanges(state([before]), before, after)).toEqual([
      { field: "person", from: null, to: "Maya" }, { field: "labels", from: null, to: "Bug" }, { field: "description", from: null, to: null },
    ]);
    expect(describeChanges(state([before]), before, { ...before, position: 9 })).toEqual([]);
  });
});

describe("quick search", () => {
  const tasks = [
    task("t1", { title: "Fix the basket total" }),
    task("t2", { title: "Basket page design", status: "done" }),
    task("t3", { title: "Basket page design review" }),
    task("t12", { title: "Write the release notes" }),
    task("t5", { title: "Order total in the basket" }),
  ];
  const titles = (text: string) => searchTasks(tasks, text, "HC").map((t) => t.title);
  it("finds a task by its key or number first", () => {
    expect(titles("HC-12")[0]).toBe("Write the release notes");
    expect(titles("hc 12")[0]).toBe("Write the release notes");
    expect(titles("#12")[0]).toBe("Write the release notes");
    expect(titles("12")[0]).toBe("Write the release notes");
  });
  it("puts titles that start with the text first, open tasks before finished ones", () => {
    expect(titles("basket")).toEqual(["Basket page design review", "Basket page design", "Fix the basket total", "Order total in the basket"]);
  });
  it("finds all the words in any order, ignoring case and extra spaces", () => {
    expect(titles("  TOTAL   basket ")).toEqual(["Fix the basket total", "Order total in the basket"]);
    expect(titles("basket notes")).toEqual([]);
  });
  it("returns nothing for empty text and keeps to the limit", () => {
    expect(titles("   ")).toEqual([]);
    expect(searchTasks(tasks, "e", "HC", 2)).toHaveLength(2);
  });
});

describe("timeline", () => {
  const a = task("t1", { startDate: "2026-03-02", dueDate: "2026-03-04" });
  const b = task("t2", { startDate: "2026-03-05", dueDate: "2026-03-06", blockedBy: ["t1"] });
  const c = task("t3", { dueDate: "2026-03-07", blockedBy: ["t2"] });
  const d = task("t4", { startDate: "2026-03-20", dueDate: "2026-03-21", blockedBy: ["t1"] });
  const dates = (list: Task[]) => Object.fromEntries(list.map((t) => [t.id, [t.startDate, t.dueDate]]));
  it("pushes the waiting tasks, keeps their length, and leaves those with enough room", () => {
    expect(dates(reschedule([a, b, c, d], "t1", "2026-03-04", "2026-03-06"))).toEqual({
      t1: ["2026-03-04", "2026-03-06"], t2: ["2026-03-07", "2026-03-08"], t3: [null, "2026-03-09"],
    });
  });
  it("does not pull tasks earlier or move finished ones", () => {
    expect(dates(reschedule([a, b], "t1", "2026-03-01", "2026-03-02"))).toEqual({ t1: ["2026-03-01", "2026-03-02"] });
    expect(dates(reschedule([a, { ...b, status: "done" }], "t1", "2026-03-04", "2026-03-09"))).toEqual({ t1: ["2026-03-04", "2026-03-09"] });
  });
  it("uses the later of two blockers and ends with damaged data", () => {
    const both = task("t5", { startDate: "2026-03-05", dueDate: "2026-03-05", blockedBy: ["t1", "t2"] });
    expect(dates(reschedule([a, b, both], "t1", "2026-03-04", "2026-03-06")).t5).toEqual(["2026-03-09", "2026-03-09"]);
    expect(reschedule([{ ...a, blockedBy: ["t2"] }, b], "t1", "2026-03-09", "2026-03-10").length).toBeGreaterThan(0);
  });
});

describe("numbers", () => {
  const tasks = [
    task("t1", { dueDate: "2026-03-01", assigneeId: "u1" }),
    task("t2", { dueDate: TODAY }),
    task("t3", { status: "done", completedOn: "2026-03-01", sprintId: "s1" }),
    task("t4", { dueDate: "2026-03-20", blockedBy: ["t5"], sprintId: "s1" }),
    task("t5", { dueDate: "2026-03-25" }),
  ];
  it("counts", () => {
    const s = getStats(tasks, state([]).people, TODAY);
    expect(s).toMatchObject({ open: 4, overdue: 1, dueSoon: 1, completed: 1 });
    expect(s.openByPerson.reduce((n, p) => n + p.count, 0)).toBe(4);
  });
  it("explains risks", () => {
    expect(getRisks(tasks, TODAY).map((r) => [r.task.id, r.reason])).toEqual([
      ["t1", "1 day overdue"], ["t2", "Due today and not started"], ["t4", 'Waits for "Task t5", which is not due earlier'],
    ]);
  });
  it("draws a sprint: starts full, future days are empty", () => {
    const line = getBurndown(state([]).sprints[0]!, [task("t1", { sprintId: "s1" }), task("t2", { sprintId: "s1", status: "done", completedOn: "2026-03-03" })], "2026-03-03");
    expect(line.slice(0, 3).map((d) => d.open)).toEqual([2, 1, null]);
    expect([line[0]!.ideal, line.at(-1)!.ideal]).toEqual([2, 0]);
  });
});

describe("small things", () => {
  it("reads and writes time", () => {
    expect(["1h 30m", "1.5h", "90", "90m", "2h", "1,5 h"].map(parseMinutes)).toEqual([90, 90, 90, 90, 120, 90]);
    expect(["", "abc", "0", "-5", "h"].map(parseMinutes)).toEqual([null, null, null, null, null]);
    expect([90, 60, 5, 0].map(formatMinutes)).toEqual(["1h 30m", "1h", "5m", "0m"]);
  });
  it("finds a place on the board", () => {
    const list = [task("t1"), task("t2"), task("t3", { status: "doing" })];
    expect(positionFor(list, "t3", "todo", "t2")).toBe(1.5);
    expect(positionFor(list, "t3", "todo", "t1")).toBe(0);
    expect(positionFor(list, "t3", "todo", null)).toBe(3);
  });
  it("filters by text, key, person and date", () => {
    const t = task("t7", { title: "Fix basket", dueDate: "2026-03-01" });
    const hit = (f: object) => matches(t, { ...NO_FILTERS, ...f }, TODAY, "HC");
    expect([hit({ text: "BASKET" }), hit({ text: "hc-7" }), hit({ assignee: "none" }), hit({ due: "overdue" })]).toEqual([true, true, true, true]);
    expect([hit({ text: "menu" }), hit({ assignee: "u1" }), hit({ due: "week" }), hit({ label: "l1" })]).toEqual([false, false, false, false]);
  });
});

describe("input checks", () => {
  it.each([{}, { title: " " }, { title: "x".repeat(121) }, { title: "a", status: "nope" }, { title: "a", dueDate: "2026-02-30" }, { title: "a", estimate: 1.5 }, { title: "a", blockedBy: "t1" }, { title: "a", subtasks: [""] }, null, []])(
    "rejects %j", (input) => expect(() => parseNewTask(input)).toThrow(),
  );
  it("ignores fields that cannot be changed and turns empty values into none", () => {
    expect(parsePatch({ id: "x", projectId: "y", completedOn: "2020-01-01", priority: "low", dueDate: "", assigneeId: null })).toEqual({ priority: "low", dueDate: null, assigneeId: null });
  });
  it("keeps a short chat that starts and ends with the person", () => {
    const chat = parseChat({ messages: Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })) });
    expect([chat[0]!.role, chat.at(-1)!.content]).toEqual(["user", "m10"]);
    expect(() => parseChat({ messages: [{ role: "system", content: "x" }] })).toThrow();
  });
});
