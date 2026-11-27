import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import {
  Box,
  Clock3,
  Layers3,
  FileText,
  Play,
  UserRound,
  ArrowDownLeft,
  PenTool,
  Workflow,
  Sparkles,
  Shapes,
  Building2,
} from "lucide-react";
import {
  getLanding,
  defaultCourse,
  defaults,
  draftLessons,
  demo,
  duration,
  money,
} from "../../services/data";
import { CheckoutLink } from "../../components/layout/Shell";
import { FaqAccordion } from "../../components/ui/Accordion";
import { Model } from "./Model";
const icons = [Clock3, Workflow, Sparkles, Shapes, Box, Building2];
export default function Landing() {
  const q = useQuery({ queryKey: ["landing"], queryFn: getLanding });
  const {
    settings: s,
    course,
    lessons,
    faq,
  } = q.data ?? {
    settings: defaults,
    course: defaultCourse,
    lessons: draftLessons,
    faq: [],
  };
  const reduced = useReducedMotion();
  return (
    <>
      <section className="hero" id="about">
        <div className="wrap hero-grid">
          <motion.div
            className="hero-copy"
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42 }}
          >
            <p className="eyebrow">
              <Sparkles size={16} /> הדור הבא של העבודה האדריכלית
            </p>
            <h1>
              {s.headline === defaults.headline ? (
                <>
                  הבינה המלאכותית
                  <br />
                  פוגשת את <bdi>Revit</bdi>
                </>
              ) : (
                s.headline
              )}
            </h1>
            <p className="hero-lead">{s.subtitle}</p>
            <div className="actions">
              <a className="button primary" href="#pricing">
                אני רוצה להצטרף לקורס <ArrowDownLeft size={19} />
              </a>
              <a className="button ghost" href="#curriculum">
                מה לומדים בקורס?
              </a>
            </div>
            <ul className="hero-facts">
              <li>
                <Play /> 8 שיעורים מעשיים
              </li>
              <li>
                <Clock3 /> למידה בקצב אישי
              </li>
              <li>
                <FileText /> קבצים וכלים נלווים
              </li>
            </ul>
          </motion.div>
          <div className="model-frame">
            <Model />
          </div>
        </div>
      </section>
      {demo && (
        <aside className="demo-strip">
          סביבת פיתוח מקומית · תוכן ועסקאות להדגמה בלבד
        </aside>
      )}
      {q.isError && (
        <p className="wrap notice" role="alert">
          טעינת פרטי הקורס נכשלה.{" "}
          <button onClick={() => void q.refetch()}>טעינה מחדש</button>
        </p>
      )}
      <section className="wrap section">
        <p className="eyebrow">הערך המקצועי</p>
        <h2>מתכנון ראשוני לעבודה מדויקת יותר</h2>
        <p className="muted intro">{course.description}</p>
        <div className="benefit-grid">
          {s.benefits.map((label, i) => {
            const Icon = icons[i % icons.length];
            return (
              <article className="benefit" key={label}>
                <span className="tile-icon">
                  <Icon size={22} />
                </span>
                <h3>{label}</h3>
              </article>
            );
          })}
        </div>
      </section>
      <section id="curriculum" className="section band">
        <div className="wrap">
          <p className="eyebrow">תוכנית הקורס</p>
          <h2>שמונה שיעורים מעשיים</h2>
          {lessons.some((x) => !x.published) && (
            <p className="muted">
              טיוטת תוכנית. הכותרות המוצעות יעודכנו לפני הפרסום.
            </p>
          )}
          <div className="lesson-grid">
            {lessons.map((l) => (
              <article className="tile" key={l.id}>
                {l.thumbnail_url ? (
                  <img
                    className="lesson-art"
                    src={l.thumbnail_url}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <div className="lesson-art pattern">
                    <Layers3 size={38} />
                    <bdi>{String(l.position).padStart(2, "0")}</bdi>
                  </div>
                )}
                <div className="tile-body">
                  <h3>{l.title}</h3>
                  <p className="muted">{l.description}</p>
                  <small>
                    <Play size={14} /> וידאו{" "}
                    <bdi>{duration(l.duration_seconds)}</bdi> · קבצים נלווים
                    לקורס
                  </small>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section id="audience" className="wrap section audience">
        <div>
          <p className="eyebrow">
            <PenTool size={16} /> קהל היעד
          </p>
          <h2>למי הקורס מתאים?</h2>
          <p className="muted">
            למי שרוצה לשלב כלי AI בתהליכי תכנון, מידול ועבודה עם Revit.
          </p>
        </div>
        <ul className="tag-list">
          {[
            "אדריכלים ואדריכליות",
            "מעצבי ומעצבות פנים",
            "מתכננים ומתכננות",
            "סטודנטים לאדריכלות",
            "משתמשי Revit",
            "אנשי BIM",
          ].map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      <section id="instructor" className="band section">
        <div className="wrap instructor">
          <div className="portrait">
            {s.instructor_image ? (
              <img
                src={s.instructor_image}
                alt={s.instructor_name}
                loading="lazy"
              />
            ) : (
              <UserRound size={76} strokeWidth={1} />
            )}
          </div>
          <div>
            <p className="eyebrow">על המרצה</p>
            <h2>{s.instructor_name || "המרצה וגישת הלימוד"}</h2>
            <p>{s.instructor_bio || "פרטי המרצה יפורסמו לקראת ההשקה."}</p>
            {[
              s.instructor_experience,
              s.instructor_specialty,
              s.instructor_goal,
            ]
              .filter(Boolean)
              .map((t) => (
                <p key={t}>{t}</p>
              ))}
          </div>
        </div>
      </section>
      <section id="pricing" className="wrap section">
        <div className="pricing">
          <div>
            <p className="eyebrow">גישה לקורס</p>
            <h2>לומדים בקצב שלכם</h2>
            <p>שמונה שיעורים מעשיים, קבצים נלווים וגישה לאזור הלמידה.</p>
          </div>
          <div className="price-summary">
            <strong>
              {course.price_agorot === null
                ? "ההרשמה טרם נפתחה"
                : money(course.price_agorot)}
            </strong>
            <p>
              {course.price_agorot === null
                ? "טיוטה · המחיר יפורסם לפני פתיחת הרכישה."
                : "תשלום חד־פעמי"}
            </p>
            {(demo || (course.published && course.price_agorot !== null)) && (
              <CheckoutLink />
            )}
          </div>
        </div>
      </section>
      <section id="faq" className="wrap section faq">
        <p className="eyebrow">מידע נוסף</p>
        <h2>שאלות נפוצות</h2>
        {q.isPending ? (
          <div className="skeleton" aria-label="טוען שאלות" />
        ) : faq.length ? (
          <FaqAccordion items={faq} />
        ) : (
          <p className="muted">שאלות ותשובות יתווספו לפני ההשקה.</p>
        )}
      </section>
    </>
  );
}
