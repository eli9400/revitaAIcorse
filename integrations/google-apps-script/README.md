# Google Apps Script עבור Revita AI

הפרויקט הקיים נקרא **RevitaAI Payment Automation** ונמצא בחשבון בעלת הקורס, המקבל הודעות מקוריות מריווחית. בעת חיבור clasp, השתמשו ב־Script ID של הפרויקט הקיים בתוך `.clasp.json` המקומי. בדקו את התוכן המרוחק לפני `clasp push`. ברשימת הקבצים של clasp צריכים להופיע המניפסט ואחד־עשר קובצי `.gs`. [מדריך clasp](https://developers.google.com/apps-script/guides/clasp)

## הרשאות

- `gmail.modify` מאפשרת לקרוא כותרות וגוף הודעות דרך שירות Gmail המתקדם ולתייג הודעות לאחר הפעלה. הרצת Dry Run משתמשת בקריאה בלבד. [הרשאות Gmail API](https://developers.google.com/workspace/gmail/api/auth/scopes)
- `script.external_request` מאפשרת לשלוח בקשת חיבור חתומה ל־Supabase, ובעתיד מאפשרת להעביר פרטי עסקאות מאושרות.
- `script.scriptapp` מאפשרת לנהל את הטריגר כשיאושר.

המניפסט כולל את שירות Gmail המתקדם. אפשר לוודא ב־**Services** שבעורך שמופיע Gmail API. אם הפרויקט משויך לפרויקט Google Cloud רגיל, יש להפעיל את Gmail API גם שם.

## הגדרות בדיקת 23 בנובמבר 2026

בעורך הפרויקט, תחת **Project Settings → Script Properties**, הגדירו את הערכים הבאים:

| שם | ערך |
| --- | --- |
| `RIVHIT_EMAIL_WEBHOOK_URL` | `https://ucpnnkfpggdfuhiehzbl.supabase.co/functions/v1/rivhit-email-payment` |
| `RIVHIT_MODE` | `dry-run` |
| `RIVHIT_START_AT` | `2026-11-23T00:00:00+02:00` |
| `RIVHIT_DRY_RUN_END_AT` | `2026-11-24T00:00:00+02:00` |

ב־Supabase תחת **Edge Functions → Secrets**, ודאו ש־`RIVHIT_PROCESSING_MODE` הוא `dry-run`. לצורך בדיקת חיבור, צרו 32 בתים אקראיים בקידוד hex באמצעות מחולל קריפטוגרפי והזינו את אותו הערך בשם `RIVHIT_EMAIL_WEBHOOK_SECRET` ב־Script Properties וב־Secrets של Supabase. הזינו אותו ישירות בשני המסכים, ושמרו אותו מחוץ לקוד, לצ׳אט ולהיסטוריית הפקודות.

## הרצה

הריצו בעורך, לפי הסדר, `runSyntheticTests`,‏ `testSupabaseConnection` ו־`dryRun`. אם Google מבקשת הרשאות בהרצה ראשונה, אשרו בחשבון בעלת הקורס. בעורך אפשר להריץ את הפונקציות בלי ליצור API executable או טריגר. אם בדיקת החיבור ממתינה לסנכרון הסוד, עדיין אפשר להריץ את `dryRun` בנפרד. [הרצת Apps Script דרך API](https://developers.google.com/apps-script/api/how-tos/execute)

Dry Run קורא רק הודעות בטווח שהוגדר ומציג ספירות. `exactSubject` מציג התאמה לנושא, `authenticatedSource` מציג את מספר ההודעות שעברו בדיקת מקור וכותרות, ו־`validPaymentDetails` מציג התאמה לפרטי העסקה. `wouldApprove` סופר עסקאות שהיו מתקבלות לפי המדיניות אילו הופעל העיבוד. עבור הודעת המקור חפשו גם `authentication.dkim.verified: true` ואת הקוד `DETAILS_PAYMENT_EMAIL_ACCEPTED`. ההרצה שולחת RAW מוגבל לפונקציית האימות, אינה שולחת עסקה לרישום ואינה משנה הודעות או תוויות. לאחר בדיקת הודעת המקור נדרש אישור נפרד לפני התקנת טריגר והפעלת עיבוד מסחרי.

ב־Execution log של `dryRun` מוצגת רשומת אבחון לכל מועמדת. `authentication` מציג קוד ומדדי התאמה לכותרות האימות, `mime` מציג ספירות חלקים ותקלות פענוח, ו־`product` ו־`transaction` מציגים התאמות ושמות שדות בלבד. חריגה מסווגת תחת `error` לפי שלב, סוג וקוד קבוע. היומן אינו כולל ערכי שדות, כותרות גולמיות או תוכן הודעה.

כאשר Gmail מאחסן את גוף הטקסט בנפרד, האבחון מציג `externalBodyParts` ו־`externalBodiesRead`. נקראים רק חלקי HTML או טקסט המשמשים כגוף ההודעה, בכפוף למגבלות גודל. `authenticationResultsPositions` מציג את המיקום ביחס לכותרות Received. `reportedMethods` מציג סטטוסים מדווחים בלבד. ההחלטה על אימות ממשיכה לדרוש כותרת יחידה במקטע הכניסה המהימן והתאמה של SPF, DKIM ו־DMARC.

כשאין גוף שמיש במענה Full, Dry Run מנסה לפענח MIME מקורי דרך Gmail API RAW תחת היקף ההרשאות הקיים. הבקשה מוגבלת לפי גודל ההודעה המשוער וגודל המענה. היומן מציג שיטה, סטטוס ואורכי טקסט בלבד. המאמת העצמאי בודק את הודעת RAW בנפרד מאבחון כותרות Gmail מסוג `GOOGLE_PROVENANCE_AMBIGUOUS`.

לאבחון הרשאה ושלמות תגובות יש להריץ diagnoseGmailAccess בחשבון בעלת הקורס. הפונקציה בודקת את הסכמת gmail.modify ומשווה קריאות Full ו־Raw דרך השירות המתקדם ודרך Gmail REST, עם מסכת שדות ובלעדיה. הדוח מכיל רק מצב קריאה, קיום שדות, אורכים, ספירת חלקים וקודי אבחון. הפונקציה אינה מפענחת גוף הודעה, משנה את התיבה או מעבירה עסקאות.

קריאת הודעות בסריקה מתבצעת ישירות מול Gmail REST, כולל Full, גיבוי Raw וחלקי MIME חיצוניים שהמפענח בוחר. הגרסה המתקדמת זמינה להשוואה באבחון ולפעולות תווית לאחר אישור עיבוד. גוף ההודעה והכותרות מנותחים בנפרד, ואישור אוטומטי דורש אימות DKIM עצמאי.

פענוח HTML מפריד בין כותרות טבלת הפריטים לשורת הפריט. שורת פריט נוספת, כולל שורה זהה, נשארת לבדיקה ידנית. שדות מחיר וסה״כ לשורה חייבים להתאים לסכום שנגבה. הצלחת חילוץ פרטי העסקה נספרת בנפרד מאימות מקור ומאימות סוג העסקה.
