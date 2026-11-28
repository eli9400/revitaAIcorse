import { useEffect } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Lock, Play, Download } from "lucide-react";
import { toast } from "sonner";
import { courseId, duration } from "../../services/data";
import { useAuth } from "../../providers/auth";
import {
  getLearning,
  recordProgress,
  videoProvider,
  getResources,
  downloadResource,
} from "../../services/learning";
import type { Lesson } from "../../services/data";
function LessonBody({
  lesson,
  user,
  done,
  previous,
  next,
}: {
  lesson: Lesson;
  user: string;
  done: boolean;
  previous?: Lesson;
  next?: Lesson;
}) {
  const query = useQueryClient();
  const media = useQuery({
    queryKey: ["media", user, lesson.id],
    queryFn: () => videoProvider.getSource(lesson),
    staleTime: 0,
    gcTime: 0,
  });
  const resources = useQuery({
    queryKey: ["resources", user, lesson.id],
    queryFn: () => getResources(lesson.id),
  });
  useEffect(() => {
    void recordProgress(user, lesson, false)
      .then(() =>
        query.invalidateQueries({
          queryKey: ["learning", user, lesson.course_id],
        }),
      )
      .catch(() => toast.error("עדכון השיעור האחרון נכשל"));
  }, [user, lesson.id, lesson.course_id, query]);
  const path = "/course/" + lesson.course_id + "/lesson/";
  const source = media.data;
  return (
    <article className="panel stack">
      <h2>{lesson.title}</h2>
      {media.isPending ? (
        <div className="player" role="status">
          טוען וידאו…
        </div>
      ) : source?.kind === "youtube" ? (
        <iframe
          className="player"
          src={source.url}
          title={lesson.title}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : source?.kind === "video" ? (
        <div className="player">
          <video
            controls
            playsInline
            src={source.url}
            poster={source.poster}
            preload="metadata"
            aria-label={lesson.title}
          />
        </div>
      ) : (
        <div className="player">
          {media.isError ? "טעינת הסרטון נכשלה" : "סרטון השיעור טרם נוסף"}
        </div>
      )}
      <p>{lesson.description}</p>
      <h3>קבצים נלווים</h3>
      {resources.isError ? (
        <p role="alert">טעינת הקבצים נכשלה.</p>
      ) : resources.isPending ? (
        <div className="skeleton" />
      ) : resources.data.length ? (
        resources.data.map((r) => (
          <button
            key={r.id}
            className="button ghost"
            onClick={() =>
              void downloadResource(lesson.id, r.id).catch(() =>
                toast.error("לא ניתן להוריד את הקובץ"),
              )
            }
          >
            <Download size={16} />
            {r.name}
          </button>
        ))
      ) : (
        <p className="muted">אין קבצים זמינים לשיעור.</p>
      )}
      <button
        className="button primary"
        disabled={done}
        onClick={() =>
          void recordProgress(user, lesson, true)
            .then(() =>
              query.invalidateQueries({
                queryKey: ["learning", user, lesson.course_id],
              }),
            )
            .catch(() => toast.error("שמירת ההתקדמות נכשלה"))
        }
      >
        {done ? "השיעור הושלם" : "סימון שיעור כהושלם"}
      </button>
      <div className="actions">
        {previous && (
          <Link className="button ghost" to={path + previous.id}>
            לשיעור הקודם
          </Link>
        )}
        {next && (
          <Link className="button ghost" to={path + next.id}>
            לשיעור הבא
          </Link>
        )}
      </div>
    </article>
  );
}
export default function Learning({
  dashboard = false,
}: {
  dashboard?: boolean;
}) {
  const { user } = useAuth();
  const p = useParams();
  const id = p.courseId ?? courseId;
  const q = useQuery({
    queryKey: ["learning", user!.id, id],
    queryFn: () => getLearning(id, user!.id),
  });
  if (q.isPending)
    return (
      <div className="wrap page">
        <div
          className="skeleton"
          role="status"
          aria-label="טוען את אזור הלמידה"
        />
      </div>
    );
  if (q.isError)
    return (
      <section className="wrap page">
        <h1>הקורס אינו זמין</h1>
        <Link to="/">לדף הבית</Link>
      </section>
    );
  const { course, lessons, enrolled, progress } = q.data;
  const completed = new Set(
    progress.filter((p) => p.completed).map((p) => p.lesson_id),
  );
  const percent = lessons.length
    ? Math.round(
        (100 * lessons.filter((l) => completed.has(l.id)).length) /
          lessons.length,
      )
    : 0;
  const fallback =
    lessons.find((l) => l.id === progress[0]?.lesson_id) ?? lessons[0];
  const current = p.lessonId
    ? lessons.find((l) => l.id === p.lessonId)
    : fallback;
  const i = lessons.findIndex((l) => l.id === current?.id);
  const path = "/course/" + id;
  return (
    <section className="wrap page stack">
      <div className="actions">
        <Link to="/profile">הפרופיל שלי</Link>
        {user?.admin && <Link to="/admin">ניהול</Link>}
      </div>
      <h1>{dashboard ? "אזור הלמידה" : course.title}</h1>
      <div className="progress">
        <progress max="100" value={percent} aria-label="התקדמות בקורס" />
        <bdi>{percent}%</bdi>
      </div>
      {dashboard ? (
        <div className="panel stack">
          <h2>{course.title}</h2>
          <p>{course.description}</p>
          <div>
            <Link
              className="button primary"
              to={enrolled && fallback ? path + "/lesson/" + fallback.id : path}
            >
              {enrolled ? "המשך למידה" : "צפייה בקורס"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="app-grid learning">
          <aside
            id="course-lessons"
            className="panel course-list"
            aria-label="רשימת שיעורים"
          >
            <h2>שיעורי הקורס</h2>
            {lessons.map((l) => (
              <NavLink
                key={l.id}
                to={path + "/lesson/" + l.id}
                className={l.id === current?.id ? "active" : undefined}
              >
                {enrolled ? (
                  completed.has(l.id) ? (
                    <CheckCircle2 size={18} />
                  ) : (
                    <Play size={18} />
                  )
                ) : (
                  <Lock size={18} />
                )}
                <span>
                  {l.position}. {l.title}{" "}
                  <small>{duration(l.duration_seconds)}</small>
                </span>
              </NavLink>
            ))}
          </aside>
          {!enrolled ? (
            <article className="panel stack">
              <h2>השיעורים נעולים</h2>
              <p>גישה לשיעורים ולקבצים נפתחת לאחר רכישת הקורס.</p>
              <div>
                <Link className="button primary" to={"/checkout?course=" + id}>
                  לסיכום ההזמנה
                </Link>
              </div>
            </article>
          ) : current ? (
            <div className="lesson-content stack">
              <a className="lesson-list-link" href="#course-lessons">
                לרשימת השיעורים
              </a>
              <LessonBody
                key={current.id}
                lesson={current}
                user={user!.id}
                done={completed.has(current.id)}
                previous={lessons[i - 1]}
                next={lessons[i + 1]}
              />
            </div>
          ) : (
            <div className="panel stack">
              <p role="status">
                {fallback
                  ? "השיעור המבוקש אינו זמין."
                  : "עדיין אין שיעורים שפורסמו בקורס."}
              </p>
              {fallback && (
                <Link to={path + "/lesson/" + fallback.id}>לשיעור זמין</Link>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
