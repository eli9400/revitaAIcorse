# Revita AI

קורס דיגיטלי בעברית על שילוב בינה מלאכותית בעבודה אדריכלית עם Autodesk Revit. הפרויקט כולל דף נחיתה RTL, אזור למידה, רכישה וממשק ניהול. תוכנית הקורס הראשונית מסומנת כטיוטה.

## הפעלה

נדרשים Node.js 24 ו־npm. מתיקיית הריפוזיטורי:

```sh
npm ci
npm run dev
```

כתובת ברירת המחדל היא http://127.0.0.1:5173. כאשר משתני Supabase ריקים, שרת הפיתוח מאפשר כניסה כתלמיד או כמנהל ועסקת הדגמה ללא חיוב. מצב זה נכלל בפיתוח בלבד. ב־Windows אפשר להשתמש ב־`npm.cmd` אם מדיניות ההרצה של PowerShell חוסמת את `npm.ps1`.

העתיקו את `.env.example` ל־`.env.local` והגדירו `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` ואת `VITE_SITE_URL` לפי הסביבה. שלושת הערכים ציבוריים. מפתחות שירות וסליקה שייכים ל־Edge Functions.

## מבנה הפרויקט

- `src/features` כולל נחיתה, חשבונות, תשלום, למידה וניהול.
- `src/components` כולל רכיבי ממשק ופריסה. `src/services` מנהל גישה לנתונים.
- `supabase/migrations` כולל סכמות, מדיניות הרשאות ותוכן ראשוני.
- `supabase/functions` כולל כתובות מדיה חתומות, checkout וקבלת עדכוני ספק.
- `tests` ו־`e2e` כוללים בדיקות רכיבים, כללי תשלום, PostgreSQL ומסלולי דפדפן.

היישום משתמש ב־React, TypeScript strict, Vite, React Router, Tailwind 4, shadcn/ui, Radix, Lucide, Motion, TanStack Query, React Hook Form, Zod, Supabase JS ו־Recharts. Vitest, React Testing Library, PGlite, Playwright, ESLint ו־Prettier משמשים בפיתוח ובבדיקה.

## חומרי קורס

מומלץ לשמור את חומרי המקור בתיקייה פרטית ליד הריפוזיטורי, לדוגמה `projects/revita-course-materials`. התחילו את שמות הסרטונים ב־`01` עד `08`. אין להכניס חומרים לתיקיות `public` או `src`.

```sh
npm run content:scan -- "C:/path/to/revita-course-materials"
```

הפקודה סורקת רק את התיקייה שנבחרה, מפיקה manifest מוחרג מ־Git ומדפיסה רשימת קבצים ואומדן תעבורה. כאשר ffprobe ו־FFmpeg זמינים מופקים גם משכי וידאו ותמונות מקדימות. לאחר זיהוי שמונה שיעורים עם מספרים ייחודיים, נגן הפיתוח קורא MP4 ותמונות מקדימות מהתיקייה המקומית. קבצים ששמם מתחיל ב״שיעור״ ומספר משויכים לשיעור. קבצים כלליים מוצגים בכל שיעור בדמו. תוצאות שיוך עמומות דורשות בחירת סדר. קבצים בפורמט אחר דורשים עותקי MP4 תואמי דפדפן. המקור נשאר בתיקייה שנבחרה.

אחרי אישור העלאה וחיבור Supabase, מנהל מעלה קבצים דרך `/admin/resources` ומגדיר וידאו דרך `/admin/lessons`. פרטי דף הבית ניתנים לעריכה ב־`/admin/settings`; מחיר ופרסום נמצאים ב־`/admin/courses`.

## בדיקות

```sh
npm run lint
npm run typecheck
npm run test
npx playwright install chromium
npm run test:e2e
npm run build
npm run preview
```

אם ההתחברות חסרה, בדקו משתני Supabase וכתובות החזרה. אם לחצן רכישה חסר, בדקו מחיר ופרסום. אם הרכישה זמינה אך התשלום נכשל, בדקו הגדרות שרת, תנאים ואישור המייל ב־Supabase וב־Gmail. קובץ שלא ניתן לנגן עשוי לדרוש קידוד H.264/AAC בתוך MP4.

תהליך הסליקה, הזמנה ממתינה והפעלה בטוחה מתוארים ב־[PAYMENT_INTEGRATION.md](PAYMENT_INTEGRATION.md).

הוראות הקמה, פריסה ומכסות נמצאות ב־[DEPLOYMENT.md](DEPLOYMENT.md). מצב ההשקה מתועד ב־[PROJECT_STATUS.md](PROJECT_STATUS.md).
