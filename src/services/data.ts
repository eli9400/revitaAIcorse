import { createClient } from "@supabase/supabase-js";
import { localRows, localCatalog } from "./local";
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } =
  import.meta.env;
export const db = url && key ? createClient(url, key) : null;
export const demo = import.meta.env.DEV && !db;
export const courseId = "10000000-0000-4000-8000-000000000001";
export const money = (n: number) =>
  new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS" }).format(
    n / 100,
  );
export const benefits = [
  "חיסכון בזמן העבודה",
  "שיפור תהליכי תכנון",
  "שילוב AI בעבודה היומיומית",
  "היכרות עם כלים חדשניים",
  "עבודה יעילה יותר עם Revit",
  "יישום מעשי בפרויקטים אמיתיים",
];
export const defaults = {
  brand: "Revita AI",
  headline: "הבינה המלאכותית פוגשת את Revit",
  subtitle:
    "גלו כיצד לשלב כלי AI בתהליכי העבודה האדריכליים שלכם באמצעות 8 שיעורים קצרים, ממוקדים ומעשיים.",
  benefits,
  logo: "",
  instructor_name: "",
  instructor_bio: "",
  instructor_experience: "",
  instructor_specialty: "",
  instructor_goal: "",
  instructor_image: "",
  contact: "",
  terms: "",
  privacy: "",
  cancellations: "",
  accessibility: "",
};
export type Course = {
  id: string;
  title: string;
  description: string;
  price_agorot: number | null;
  published: boolean;
};
export type Lesson = {
  id: string;
  course_id: string;
  position: number;
  title: string;
  description: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  published: boolean;
};
export const defaultCourse: Course = {
  id: courseId,
  title: "בינה מלאכותית בעבודה אדריכלית עם Revit",
  description:
    "שמונה שיעורים קצרים המחברים בין תכנון אדריכלי, מידול ועבודה עם כלי AI.",
  price_agorot: null,
  published: false,
};
const lessonTitles = [
  "היכרות עם AI בתכנון",
  "בניית תהליך עבודה",
  "מרעיון להמחשה",
  "עבודה עם מודל Revit",
  "תיעוד וקבלת החלטות",
  "בחינת חלופות תכנון",
  "שילוב כלים בפרויקט",
  "סיכום ויישום עצמאי",
];
export const draftLessons: Lesson[] = lessonTitles.map((title, i) => ({
  id: "20000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
  course_id: courseId,
  position: i + 1,
  title,
  description: "נושא מוצע לשיעור. פרטי התוכן יעודכנו עם פרסום התוכנית.",
  duration_seconds: null,
  thumbnail_url: null,
  published: false,
}));
const sampleFaq = [
  {
    id: "1",
    question: "כמה שיעורים יש בקורס?",
    answer: "הקורס כולל שמונה שיעורי וידאו קצרים וקבצים נלווים.",
  },
  {
    id: "2",
    question: "האם אפשר ללמוד בקצב שלי?",
    answer: "כן. אזור הלמידה מאפשר לחזור לשיעורים ולשמור את ההתקדמות.",
  },
  {
    id: "3",
    question: "באיזו שפה הקורס?",
    answer:
      "הקורס והממשק בעברית, עם שימוש במונחים המקצועיים באנגלית לפי הצורך.",
  },
];
export async function getLanding() {
  if (demo) {
    const { videos } = await localCatalog();
    return {
      settings: {
        ...defaults,
        ...localRows<{ id: string; content: Partial<typeof defaults> }>(
          "site_settings",
        )[0]?.content,
      },
      course: localRows("courses", [defaultCourse])[0],
      lessons: localRows("lessons", draftLessons)
        .map((l) => ({
          ...l,
          duration_seconds:
            l.duration_seconds ??
            videos.find((v) => v.lesson === Number(l.id.slice(-12)))
              ?.durationSeconds ??
            null,
        }))
        .sort((a, b) => a.position - b.position),
      faq: localRows("faq_items", sampleFaq),
    };
  }
  if (!db)
    return {
      settings: defaults,
      course: defaultCourse,
      lessons: draftLessons,
      faq: sampleFaq,
    };
  const [settings, course, faq] = await Promise.all([
    db.from("site_settings").select("content").eq("id", 1).single(),
    db.from("courses").select("*").eq("id", courseId).maybeSingle(),
    db.from("faq_items").select("id,question,answer").order("position"),
  ]);
  if (settings.error || course.error || faq.error)
    throw Error("לא ניתן לטעון את פרטי הקורס");
  const lessons = await db
    .from("lessons")
    .select("*")
    .eq("course_id", courseId)
    .eq("published", true)
    .order("position");
  if (lessons.error) throw lessons.error;
  return {
    settings: { ...defaults, ...settings.data.content } as typeof defaults,
    course: (course.data ?? defaultCourse) as Course,
    lessons: lessons.data.length ? (lessons.data as Lesson[]) : draftLessons,
    faq: faq.data,
  };
}
export function duration(seconds: number | null) {
  return seconds === null
    ? ""
    : new Intl.NumberFormat("he-IL").format(Math.floor(seconds / 60)) +
        ":" +
        String(seconds % 60).padStart(2, "0") +
        " דקות";
}
