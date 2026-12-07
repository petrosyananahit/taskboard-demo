import { useCallback, useEffect, useRef, useState } from "react";
import { byPosition, positionFor } from "../shared/rules";
import type { LiveMessage, NewTask, ProjectData, Status, Task, TaskPatch } from "../shared/types";
import { ApiError, call } from "./api";

/** Loads a project, keeps it up to date with everyone's changes, and saves your own. */
export function useProject(id: string, onNotification: () => void) {
  const [data, setData] = useState<ProjectData | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState("");
  const [lost, setLost] = useState(false);
  const notify = useRef(onNotification);
  notify.current = onNotification;

  const load = useCallback(async () => {
    try {
      setData(await call<ProjectData>("GET", `/projects/${id}/data`));
      setError("");
    } catch (e) {
      if (e instanceof ApiError && [401, 404].includes(e.status)) setLost(true);
      setError((e as Error).message);
    }
  }, [id]);

  const put = useCallback((tasks: Task[]) => {
    const fresh = new Map(tasks.map((t) => [t.id, t]));
    setData((d) => d && { ...d, tasks: [...d.tasks.filter((t) => !fresh.has(t.id)), ...tasks].sort(byPosition) });
  }, []);
  const drop = useCallback((taskId: string) => setData((d) => d && { ...d, tasks: d.tasks.filter((t) => t.id !== taskId) }), []);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const connect = () => {
      socket = new WebSocket(`${location.origin.replace("http", "ws")}/api/projects/${id}/live`);
      socket.onopen = () => {
        // Something may have changed while the connection was down.
        if (attempts) void load();
        attempts = 0;
        setConnected(true);
      };
      socket.onmessage = (e) => {
        if (e.data === "pong") return;
        const message = JSON.parse(String(e.data)) as LiveMessage;
        if (message.type === "tasks") put(message.tasks);
        else if (message.type === "removed") drop(message.id);
        else if (message.type === "online") setOnline(message.ids);
        else if (message.type === "notifications") notify.current();
        else void load();
      };
      socket.onclose = (e) => {
        if (stopped) return;
        setConnected(false);
        setOnline([]);
        if (e.code === 4003) return void load();
        timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts++));
      };
    };

    void load();
    connect();
    const ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send("ping"), 30_000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(ping);
      socket?.close();
    };
  }, [id, load, put, drop]);

  const base = `/projects/${id}`;
  return {
    data,
    online,
    connected,
    error,
    lost,
    load,
    clearError: () => setError(""),
    put,

    create: async (input: NewTask) => {
      const task = await call<Task>("POST", `${base}/tasks`, input);
      put([task]);
      return task;
    },
    /** Shows the change at once, and takes it back if saving fails. */
    update: async (taskId: string, patch: TaskPatch) => {
      const before = data?.tasks.find((t) => t.id === taskId);
      if (before) put([{ ...before, ...patch }]);
      try {
        put([await call<Task>("PATCH", `${base}/tasks/${taskId}`, patch)]);
      } catch (e) {
        if (before) put([before]);
        throw e;
      }
    },
    toggleSubtask: async (task: Task, subtaskId: string, done: boolean) => {
      put([{ ...task, subtasks: task.subtasks.map((s) => (s.id === subtaskId ? { ...s, done } : s)) }]);
      try {
        put([await call<Task>("PATCH", `${base}/tasks/${task.id}/subtasks/${subtaskId}`, { done })]);
      } catch (e) {
        put([task]);
        throw e;
      }
    },
    remove: async (taskId: string) => {
      await call("DELETE", `${base}/tasks/${taskId}`);
      drop(taskId);
    },
    /** Shows the move at once, and puts the card back if saving fails. */
    move: async (taskId: string, status: Status, beforeId: string | null) => {
      const before = data?.tasks.find((t) => t.id === taskId);
      if (!data || !before) return;
      const position = positionFor(data.tasks, taskId, status, beforeId);
      put([{ ...before, status, position, completedOn: status === "done" ? (before.completedOn ?? data.today) : null }]);
      setError("");
      try {
        put([await call<Task>("PATCH", `${base}/tasks/${taskId}`, { status, position })]);
      } catch (e) {
        put([before]);
        setError((e as Error).message);
      }
    },
    setDates: async (taskId: string, startDate: string, dueDate: string, preview: Task[]) => {
      const before = data?.tasks.filter((t) => preview.some((p) => p.id === t.id)) ?? [];
      put(preview);
      setError("");
      try {
        put(await call<Task[]>("PUT", `${base}/tasks/${taskId}/dates`, { startDate, dueDate }));
      } catch (e) {
        put(before);
        setError((e as Error).message);
      }
    },
    /** Comments, subtasks and time all answer with the fresh task. */
    onTask: async (method: "POST" | "PATCH" | "DELETE", taskId: string, path: string, body?: unknown) => put([await call<Task>(method, `${base}/tasks/${taskId}/${path}`, body)]),
  };
}
export type ProjectApi = ReturnType<typeof useProject>;
