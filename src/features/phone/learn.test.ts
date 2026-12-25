import { beforeEach, expect, it, vi } from "vitest";

import { changeCourse, undoCourse } from "@/features/learn/course-actions";

import { changeCourseAtOnce, undoCourseAtOnce } from "./learn";

vi.mock("server-only", () => ({}));
vi.mock("@/features/learn/course-actions", () => ({ changeCourse: vi.fn(), undoCourse: vi.fn() }));

const lessons = { kind: "lessons" as const, lessons: ["a"] };
const status = { kind: "status" as const, to: "plan" as const };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(undoCourse).mockResolvedValue({ ok: true });
});

it("makes each change on the version that the previous one left", async () => {
  vi.mocked(changeCourse).mockResolvedValueOnce({ ok: true, undo: "u1", updatedAt: "v2", logIds: ["l1"], grew: 30 }).mockResolvedValueOnce({ ok: true, undo: "u2", updatedAt: "v3" });
  expect(await changeCourseAtOnce("c", [lessons, status], "v1")).toEqual({ ok: true, undo: ["u1", "u2"], logIds: ["l1"], grew: 30 });
  expect(vi.mocked(changeCourse).mock.calls).toEqual([["c", lessons, "v1"], ["c", status, "v2"]]);
});

it("takes back the first change when the second one fails", async () => {
  vi.mocked(changeCourse).mockResolvedValueOnce({ ok: true, undo: "u1", updatedAt: "v2" }).mockResolvedValueOnce({ ok: false, message: "Nie", limit: "learn" });
  expect(await changeCourseAtOnce("c", [lessons, status], "v1")).toEqual({ ok: false, message: "Nie", limit: "learn" });
  expect(vi.mocked(undoCourse).mock.calls).toEqual([["u1"]]);
});

it("undoes from the last change", async () => {
  await undoCourseAtOnce(["u1", "u2"]);
  expect(vi.mocked(undoCourse).mock.calls).toEqual([["u2"], ["u1"]]);
});
