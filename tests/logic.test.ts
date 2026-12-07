import { describe, expect, it } from "vitest";
import { addDays, isDay } from "../shared/dates";
import { sampleTasks } from "../shared/sample";
import { getStats } from "../shared/stats";
import type { Task } from "../shared/types";
import { positionFor } from "../src/position";
import { eventsToText, systemPrompt } from "../worker/assistant";
import { parseChat, parseNewTask, parsePatch } from "../worker/validate";

const TODAY = "2026-03-01";
const tasks: Task[] = sampleTasks(TODAY).map((t, i) => ({ ...t, id: i + 1 }));

describe("dates", () => {
  it("crosses months and rejects days that do not exist", () => {
    expect(addDays(TODAY, -1)).toBe("2026-02-28");
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-02-28")).toBe(true);
  });
});

describe("stats", () => {
  it("counts the sample data", () => {
    const s = getStats(tasks, TODAY);
    expect(s).toMatchObject({ open: 10, overdue: 2, completed: 8 });
    expect(s.completedPerDay).toHaveLength(14);
    expect(s.openByPerson.reduce((n, p) => n + p.count, 0)).toBe(s.open);
    expect(s.attention.map((t) => t.dueDate)).toEqual([...s.attention.map((t) => t.dueDate)].sort());
  });
  it("does not call a task due today overdue", () => {
    const task = { ...tasks[0]!, dueDate: TODAY };
    expect(getStats([task], TODAY)).toMatchObject({ overdue: 0, dueSoon: 1 });
  });
  it("works with an empty board", () => {
    expect(getStats([], TODAY)).toMatchObject({ open: 0, overdue: 0, attention: [] });
  });
});

describe("moving a card", () => {
  it("puts it before another card, at the top, and at the end", () => {
    const column = tasks.filter((t) => t.status === "todo");
    const between = positionFor(tasks, 6, "todo", column[1]!.id);
    expect(between).toBeGreaterThan(column[0]!.position);
    expect(between).toBeLessThan(column[1]!.position);
    expect(positionFor(tasks, 6, "todo", column[0]!.id)).toBeLessThan(column[0]!.position);
    expect(positionFor(tasks, 6, "todo", null)).toBeGreaterThan(column.at(-1)!.position);
    expect(positionFor([], 1, "done", null)).toBe(1);
  });
});

describe("input checks", () => {
  it("fills in defaults and trims the title", () => {
    expect(parseNewTask({ title: "  Call the owner " })).toEqual({
      title: "Call the owner", description: "", status: "todo", priority: "medium", assignee: null, dueDate: null,
    });
  });
  it.each([{}, { title: " " }, { title: "x".repeat(121) }, { title: "a", status: "nope" }, { title: "a", assignee: "Bob" }, { title: "a", dueDate: "2026-02-30" }, null, []])(
    "rejects %j",
    (input) => expect(() => parseNewTask(input)).toThrow(),
  );
  it("ignores fields that cannot be changed", () => {
    expect(parsePatch({ id: 9, workspace_id: "x", priority: "low" })).toEqual({ priority: "low" });
  });
  it("keeps a short chat history that starts and ends with the person", () => {
    const long = Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
    const result = parseChat({ messages: long });
    expect(result[0]!.role).toBe("user");
    expect(result.at(-1)!.content).toBe("m10");
    expect(result.length).toBeLessThanOrEqual(6);
    expect(() => parseChat({ messages: [{ role: "system", content: "x" }] })).toThrow();
    expect(() => parseChat({ messages: [{ role: "user", content: "x".repeat(501) }] })).toThrow();
  });
});

describe("assistant", () => {
  it("gives the model the same totals as the dashboard", () => {
    const s = getStats(tasks, TODAY);
    expect(systemPrompt(tasks, TODAY)).toContain(`${s.open} open, ${s.overdue} overdue, ${s.dueSoon} due in the next 7 days, ${s.completed} completed`);
  });
  it("reads both stream formats, also when split in the middle of a character", async () => {
    const bytes = new TextEncoder().encode(
      'data: {"response":"Café "}\n\ndata: {"choices":[{"delta":{"content":"is open"}}]}\n\ndata: {"choices":[],"usage":{}}\n\ndata: [DONE]\n\n',
    );
    const source = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3));
        c.close();
      },
    });
    expect(await new Response(source.pipeThrough(eventsToText())).text()).toBe("Café is open");
  });
});
