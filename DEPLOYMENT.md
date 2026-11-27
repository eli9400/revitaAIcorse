# פריסה ועלויות

## Supabase

צרו פרויקטים נפרדים לייצור ולבדיקת סליקה. לאחר הזדהות CLI והרשאה לפרויקט מריצים `supabase link`, `supabase db push` ו־`supabase functions deploy`. ב־Auth הגדירו Site URL ואת כתובות `/auth/callback` ו־`/reset` של כל סביבה. השאירו אימות דואר פעיל. הגדירו שולח SMTP מתאים להפצה ובדקו את מכסותיו. עבור Google OAuth הגדירו ספק Google ב־Supabase ואת כתובת החזרה שמוצגת בלוח הבקרה של Supabase.

אחרי שהמנהל יוצר חשבון ומאמת דואר, העניקו הרשאה דרך SQL Editor לפי מזהה שאומת:

```sql
insert into public.user_roles(user_id, role)
values ('<UUID של חשבון המנהל>', 'admin');
```

## Cloudflare Pages

חברו את הריפוזיטורי והענף `main`, הגדירו Node 24, פקודת בנייה `npm run build` ותיקיית יעד `dist`. הגדירו משתני סביבה לפי `.env.example` וסביבת ה־Supabase המתאימה. הפעילו HTTPS. הקובץ `_redirects` מוגדר לנתיבי React Router והבנייה מפיקה canonical, robots ו־sitemap כשיש `VITE_SITE_URL`. אין להפעיל אינדוקס של כתובת staging.

## סליקה

את הסודות הבאים מגדירים בצד Edge בלבד:

| משתנה | ערך |
| --- | --- |
| APP_ORIGIN | מקור ה־HTTPS של האתר ללא לוכסן בסוף |
| PUBLIC_SUPABASE_URL | מקור ה־HTTPS הציבורי של פרויקט Supabase |
| APP_ENV | staging או production |
| GROW_MODE | sandbox בפרויקט staging או live בפרויקט production |
| GROW_USER_ID / GROW_PAGE_CODE | מזהי החשבון שהספק מנפיק |
| GROW_WEBHOOK_SECRET | 32 בתים אקראיים בקידוד hex |
| GROW_APPROVAL_PATH | שם שיטת האישור שאישר Grow לחשבון |
| GROW_CHECKOUT_HOST | שם המארח המאושר של דף התשלום |

יש לקבל מ־Grow חשבון בדיקה ודף תשלום שמאפשר את אמצעי התשלום המבוקשים, כולל Google Pay. יש לאמת זיהוי קבלת תשלום ושוברים, ביטול, כישלון והחזר בסביבת בדיקה. לפי Grow, ארנקים חיצוניים עלולים לחייב גם בסביבת הבדיקות, ולכן בדיקה שלהם דורשת אישור לתשלום אפשרי. האינטגרציה מטפלת בהחזר מלא כשהספק מחזיר אירוע תואם. טיפול חשבונאי והחזרים חלקיים מנוהלים אצל הספק. פרטי קשר, מסמכים משפטיים ומחיר נקבעים על ידי בעלת הקורס. עלויות סליקה נפרדות מעלויות אירוח ונקבעות מול Grow. [הנחיות הייצור](https://developers.grow.business/reference/live-environment) · [הנחיות הבדיקה](https://developers.grow.business/docs/grow-app-for-make)

## מכסות ואחסון וידאו

| ספק | מכסה ואופן גישה |
| --- | --- |
| Cloudflare Pages Free | עד 500 בניות בחודש, 20,000 קבצים ו־25 MiB לקובץ. מתאים ל־Frontend. |
| Supabase Free | 500 MB למסד, 1 GB לאחסון, 5 GB תעבורה רגילה ו־5 GB ממטמון, ועד 50,000 משתמשים פעילים בחודש. פרויקטים עשויים להיעצר לאחר שבוע ללא פעילות. אפשר לחתום כתובות לקבצים פרטיים. |
| Cloudflare R2 Standard | 10 GB-month, מיליון פעולות Class A ועשרה מיליון פעולות Class B בחודש במסגרת החינמית. יציאה ישירה מ־R2 פטורה מחיובי egress. השירות כרוך בהפעלת מנוי R2 עם יכולת חיוב על חריגה, והפקת כתובות חתומות דורשת ספק וידאו נוסף בצד השרת. |
| YouTube Unlisted | נגן מותאם לדפדפן, ללא בקרת גישה אמיתית לקישור. |
| Cloudflare Stream | שירות מנוהל לקידוד והפצה עם גישה חתומה ותמחור לפי אחסון וצפייה. |

[Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Supabase](https://supabase.com/pricing) · [R2](https://developers.cloudflare.com/r2/pricing/) · [YouTube](https://support.google.com/youtube/answer/157177) · [Stream](https://developers.cloudflare.com/stream/pricing/)

אם נפח כל שמונת הסרטונים הוא V, צפייה מלאה אחת לכל תלמיד צורכת בקירוב 10V, 50V, 100V או 500V בהתאמה. צפיות חוזרות, קבצים נלווים, טווחי וידאו ומטמון משפיעים על השימוש בפועל. פקודת המיפוי מחשבת אומדן על בסיס גודל הקבצים. נמדדו 49.94 MB לווידאו וכ־0.35 MB לקבצי העזר. לצפייה מלאה אחת נדרשים כ־0.50 GB ל־10 תלמידים, 2.50 GB ל־50, 4.99 GB ל־100 ו־24.97 GB ל־500. Supabase Storage פרטי מתאים מבחינת נפח הקבצים להשקה קטנה. 100 צפיות מלאות מתקרבות למכסת התעבורה הרגילה עוד לפני תעבורת יתר האתר. ב־500 צפיות R2 מציע נפח מספיק, בכפוף לאישור הפעלת חיוב ולהוספת מתאם כתובות חתומות.
