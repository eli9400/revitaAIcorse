# הפעלת אוטומציית ריווחית

## בדיקת ייצור לעסקת הניסיון

1. בעורך **RevitaAI Payment Automation** בחשבון בעלת הקורס, פתחו **Project Settings → Script Properties**. השאירו את `RIVHIT_MODE` בערך `dry-run` ואת `RIVHIT_START_AT` ו־`RIVHIT_DRY_RUN_END_AT` בטווח ששימש לבדיקה המוצלחת של הודעת הניסיון. ב־Supabase, מצב העיבוד צריך להיות `RIVHIT_PROCESSING_MODE=enabled`.
2. בחרו `runRivhitPilot` בעורך ולחצו **Run**. הפונקציה דורשת הודעה אחת שעומדת בתנאים בטווח, שולחת רק אותה לרישום ושולחת אותה שוב לבדיקת כפילות. היא אינה מתקינה טריגר או משנה תוויות Gmail.
3. ביומן ההרצה בדקו `matched: 1` ו־`repeatDuplicate: 1`, ושמרו את הערך `liveStartAt`. אם התקבל `pending: 1`, היכנסו לאתר מחשבון הרוכש עם אותה כתובת דוא״ל מאומתת. אם התקבל `existing: 1`, בדקו את מצב הרשומה הקיימת. בכל המקרים, לפני התקנת הטריגר ודאו במסך הרכישות שיש שובר משויך אחד ושהרוכש יכול לפתוח את הקורס.

## הפעלה, עצירה והפעלה מחדש

- אחרי שהשיוך והכפילות אומתו, העתיקו את `liveStartAt` לערך `RIVHIT_START_AT`. שמרו את `RIVHIT_MODE=enabled` והריצו `installTrigger` מחשבון בעלת הקורס. הפונקציה מחליפה את הטריגרים הקיימים לפונקציה `processRivhitPayments` של החשבון שמריץ אותה. במסך **Triggers** ודאו שמופיעה רשומה אחת בלבד לפונקציה, בתדירות של דקה.
- לעצירה, הריצו `removeTrigger`, הגדירו `RIVHIT_MODE=dry-run` ב־Script Properties ו־`RIVHIT_PROCESSING_MODE=dry-run` תחת **Supabase → Edge Functions → Secrets**.
- להפעלה מחדש, בחרו אם להשאיר את תאריך ההתחלה כדי לקלוט הודעות מתקופת העצירה או לקבוע תאריך חדש כדי לדלג עליהן. ודאו ששני משתני המצב הם `enabled` והריצו שוב `installTrigger` מאותו חשבון.
