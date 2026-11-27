import { db, demo, courseId, defaultCourse, draftLessons } from "./data";
import type { Lesson, Course } from "./data";
import { localCatalog, localRows } from "./local";
export type Resource = { id: string; name: string };
type Progress = { lesson_id: string; completed: boolean; visited_at: string };
export function demoEnrollment(user: string, id: string) {
  return (
    demo &&
    (localRows<{
      id: string;
      user_id: string;
      course_id: string;
      active: boolean;
    }>("enrollments").find(
      (row) => row.user_id === user && row.course_id === id,
    )?.active ??
      sessionStorage.getItem("revita.enrollment." + user + "." + id) === "yes")
  );
}
export function grantDemo(user: string, id: string) {
  if (demo && id === courseId)
    sessionStorage.setItem("revita.enrollment." + user + "." + id, "yes");
}
export async function getLearning(id: string, user: string) {
  if (demo && id === courseId)
    return {
      course: localRows("courses", [defaultCourse])[0],
      lessons: await localLessons(),
      enrolled: demoEnrollment(user, id),
      progress: JSON.parse(
        sessionStorage.getItem("revita.progress." + user) ?? "[]",
      ) as Progress[],
    };
  if (!db) throw Error("שירות הלמידה עדיין אינו זמין");
  const [course, lessons, enrollment, progress] = await Promise.all([
    db.from("courses").select("*").eq("id", id).single(),
    db
      .from("lessons")
      .select("*")
      .eq("course_id", id)
      .eq("published", true)
      .order("position"),
    db
      .from("enrollments")
      .select("id")
      .eq("course_id", id)
      .eq("user_id", user)
      .eq("active", true)
      .maybeSingle(),
    db
      .from("lesson_progress")
      .select("lesson_id,completed,visited_at")
      .eq("course_id", id)
      .eq("user_id", user)
      .order("visited_at", { ascending: false }),
  ]);
  if (course.error || lessons.error || enrollment.error || progress.error)
    throw Error("לא ניתן לטעון את הקורס");
  return {
    course: course.data as Course,
    lessons: lessons.data as Lesson[],
    enrolled: !!enrollment.data,
    progress: progress.data as Progress[],
  };
}
export async function recordProgress(
  user: string,
  lesson: Lesson,
  mark: boolean,
) {
  if (demo) {
    if (!demoEnrollment(user, lesson.course_id)) throw Error("נדרשת רכישה");
    const k = "revita.progress." + user;
    const progress = JSON.parse(
      sessionStorage.getItem(k) ?? "[]",
    ) as Progress[];
    sessionStorage.setItem(
      k,
      JSON.stringify([
        {
          lesson_id: lesson.id,
          completed:
            mark ||
            !!progress.find((p) => p.lesson_id === lesson.id)?.completed,
          visited_at: new Date().toISOString(),
        },
        ...progress.filter((p) => p.lesson_id !== lesson.id),
      ]),
    );
    return;
  }
  if (!db) throw Error("השירות אינו זמין");
  const r = await db.rpc("record_progress", {
    target_lesson: lesson.id,
    mark_complete: mark,
  });
  if (r.error) throw r.error;
}
export interface VideoProvider {
  getSource(
    lesson: Lesson,
  ): Promise<{
    kind: "video" | "youtube";
    url: string;
    poster?: string;
  } | null>;
}
export const videoProvider: VideoProvider = {
  async getSource(lesson) {
    if (demo) {
      const url =
        "/__course-local/video/" + lesson.id.slice(-12).replace(/^0+/, "");
      const { videos } = await localCatalog();
      const video = videos.find(
        (v) => v.lesson === Number(lesson.id.slice(-12)),
      );
      return video && (await fetch(url, { method: "HEAD" })).ok
        ? { kind: "video", url, poster: video.thumbnail ?? undefined }
        : null;
    }
    if (!db) return null;
    const r = await db.functions.invoke("media", {
      body: { lessonId: lesson.id },
    });
    if (r.error) throw r.error;
    return r.data.source;
  },
};
export async function localLessons() {
  const { videos } = await localCatalog();
  return localRows("lessons", draftLessons)
    .map((lesson) => {
      const info = videos.find(
        (v) => v.lesson === Number(lesson.id.slice(-12)),
      );
      return {
        ...lesson,
        duration_seconds:
          lesson.duration_seconds ?? info?.durationSeconds ?? null,
      };
    })
    .sort((a, b) => a.position - b.position);
}
export async function getResources(lessonId: string) {
  if (demo) {
    const { resources } = await localCatalog();
    return resources.filter(
      (r) => r.lesson === Number(lessonId.slice(-12)) || r.lesson === null,
    );
  }
  if (!db) return [] as Resource[];
  const r = await db
    .from("lesson_resources")
    .select("id,name")
    .eq("lesson_id", lessonId)
    .order("name");
  if (r.error) throw r.error;
  return r.data as Resource[];
}
export async function downloadResource(lessonId: string, resourceId: string) {
  if (demo) {
    const a = document.createElement("a");
    a.href = "/__course-local/resource/" + encodeURIComponent(resourceId);
    a.click();
    return;
  }
  if (!db) throw Error("השירות אינו זמין");
  const r = await db.functions.invoke("media", {
    body: { lessonId, resourceId },
  });
  if (r.error) throw r.error;
  const a = document.createElement("a");
  a.href = r.data.url;
  a.rel = "noreferrer";
  a.click();
}
