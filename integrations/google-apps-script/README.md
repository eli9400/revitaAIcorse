# Google Apps Script עבור Revita AI

יש להתקין תחת חשבון בעלת הקורס, שמקבל הודעות מקוריות מריווחית. עם clasp, אפשר להעלות את הקבצים לפרויקט Apps Script בבעלות החשבון. בהתקנה ידנית פותחים פרויקט עצמאי ב־[Apps Script](https://script.google.com), מעתיקים את קובצי `.gs` ואת `appsscript.json`, ובודקים ששירות Gmail המתקדם מופעל. באפליקציה המקושרת לפרויקט Google Cloud רגיל יש להפעיל גם את Gmail API בפרויקט המקושר. [מדריך clasp](https://developers.google.com/apps-script/guides/clasp)

## הרשאות

- `gmail.modify` נדרשת לקריאת כותרות וגוף הודעות באמצעות Gmail API ולהוספת תוויות. הקוד מסנן הודעות הקשורות לקורס ומשתמש בשדות העסקה המוגדרים. [הרשאות Gmail API](https://developers.google.com/workspace/gmail/api/auth/scopes)
- `script.external_request` מאפשרת לשלוח נתוני עסקה מצומצמים לפונקציית Supabase הקבועה.
- `script.scriptapp` מאפשרת יצירה והסרה של הטריגר.

## הגדרה ראשונה

ב־Script Properties הגדירו `RIVHIT_EMAIL_WEBHOOK_URL` לכתובת הפונקציה, `RIVHIT_EMAIL_WEBHOOK_SECRET` לסוד hex באורך 64 תווים שתואם לסוד ב־Edge, `RIVHIT_START_AT` למועד ISO מפורש עם אזור זמן, ו־`RIVHIT_MODE=dry-run`. השתמשו ב־32 בתים אקראיים ממחולל קריפטוגרפי. הזינו את הסוד ישירות בשני השירותים. אל תדביקו אותו בקוד, בהודעות או בפקודה שנשמרת בהיסטוריה.

הריצו `runSyntheticTests`, אחר כך `testSupabaseConnection` ו־`dryRun`. Dry Run מדווח ספירות בלבד. בדקו שם התאמה להודעת המקור, כולל SPF, DKIM, DMARC, תיאור, מסוף וסוג עסקה. כאשר בדיקת המקור אינה מספיקה, נהלו עסקאות ידנית. אחרי אישור נפרד להפעלה, התקינו טריגר דרך `installTrigger`. להסרה הריצו `removeTrigger`.
