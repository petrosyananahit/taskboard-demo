import { addDays } from "./dates";
import type { Priority, Status, TaskInput } from "./types";

type Row = [Status, string, Priority, string | null, number | null, string];

// The number is days from today: the due date, or for finished tasks the day they were completed.
const ROWS: Row[] = [
  ["todo", "Write the App Store description", "medium", "Maya", 6, "Short version first, then the long one. Mention pickup and loyalty points."],
  ["todo", "Add Apple Pay and Google Pay", "high", "Jonas", 5, "Card payments already work. Use the same order flow."],
  ["todo", "Plan the launch day checklist", "low", "Maya", 12, ""],
  ["todo", "Translate the menu into Spanish", "low", null, 15, "The owner will send the approved drink names."],
  ["todo", "Show opening hours for each cafe", "medium", "Priya", 8, "Include holidays."],
  ["doing", "Order status screen", "high", "Priya", 2, "Received, being made, ready for pickup. Update without a refresh."],
  ["doing", "Push notification when an order is ready", "high", "Jonas", -1, "Works on Android. iPhone permission screen is still missing."],
  ["doing", "Loyalty points on the profile screen", "medium", "Leo", 4, "One point for each dollar. Free drink at 80 points."],
  ["review", "Fix the basket total with two discounts", "high", "Jonas", -2, "The second discount was applied to the full price."],
  ["review", "Menu photos load faster", "medium", "Leo", 1, "Smaller files and loading only what is on the screen."],
  ["done", "Sign in with email code", "high", "Jonas", -1, ""],
  ["done", "Cafe list with a map", "medium", "Priya", -2, ""],
  ["done", "Save favourite drinks", "low", "Leo", -2, ""],
  ["done", "Drink options: size, milk, extras", "high", "Priya", -4, ""],
  ["done", "Menu categories and search", "medium", "Leo", -5, ""],
  ["done", "Card payments", "high", "Jonas", -7, ""],
  ["done", "Basket screen", "medium", "Priya", -8, ""],
  ["done", "Agree on the screens with the owner", "high", "Maya", -11, ""],
];

export type SampleTask = TaskInput & { completedOn: string | null; position: number };

export const sampleTasks = (today: string): SampleTask[] =>
  ROWS.map(([status, title, priority, assignee, offset, description], i) => {
    const day = offset === null ? null : addDays(today, offset);
    return { title, description, status, priority, assignee, dueDate: day, completedOn: status === "done" ? day : null, position: i + 1 };
  });
