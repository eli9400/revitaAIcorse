# פריסה ועלויות

## Supabase

פרויקט הייצור הקיים נמצא בפרנקפורט. לבדיקות שמבצעות כתיבה או יוצרות עסקאות, השתמשו בסביבה מקומית ובנתונים סינתטיים. לאחר הזדהות CLI והרשאה לפרויקט מריצים `supabase link`, `supabase db push` ו־`supabase functions deploy media rivhit-email-payment`. ב־Auth הגדירו Site URL ואת כתובות `/auth/callback` ו־`/reset` של כל סביבה. השאירו אימות דואר פעיל. הגדירו שולח SMTP מתאים להפצה ובדקו את מכסותיו. עבור Google OAuth הגדירו ספק Google ב־Supabase ואת כתובת החזרה שמוצגת בלוח הבקרה של Supabase.

אחרי שהמנהל יוצר חשבון ומאמת דואר, העניקו הרשאה דרך SQL Editor לפי מזהה שאומת:

```sql
insert into public.user_roles(user_id, role)
values ('<UUID של חשבון המנהל>', 'admin');
```

## Cloudflare Pages

חברו את הריפוזיטורי והענף `main`, הגדירו Node 24, פקודת בנייה `npm run build` ותיקיית יעד `dist`. הגדירו משתני סביבה לפי `.env.example` וסביבת ה־Supabase המתאימה. הפעילו HTTPS. הקובץ `_redirects` מוגדר לנתיבי React Router והבנייה מפיקה canonical, robots ו־sitemap כשיש `VITE_SITE_URL`. אין להפעיל אינדוקס של כתובת staging.

## סליקה ומדיה

הייצור משתמש בקישור iCredit ובאישור עקיף דרך Gmail. פרסו במפורש את `media` ואת `rivhit-email-payment`, והגדירו `APP_ORIGIN` לכתובת האתר. התחילו במצב Dry Run לפי [PAYMENT_INTEGRATION.md](PAYMENT_INTEGRATION.md).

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
