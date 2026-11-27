insert into public.site_settings(id) values(1);
insert into public.courses(id,title,description) values('10000000-0000-4000-8000-000000000001','בינה מלאכותית בעבודה אדריכלית עם Revit','שמונה שיעורים קצרים המחברים בין תכנון אדריכלי, מידול ועבודה עם כלי AI.');
insert into public.lessons(id,course_id,position,title,description)
select ('20000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'10000000-0000-4000-8000-000000000001',i,'טיוטה – שיעור '||i,'תיאור השיעור יתווסף לפני הפרסום.'
from generate_series(1,8) i;
insert into public.faq_items(position,question,answer) values
 (1,'כמה שיעורים יש בקורס?','הקורס כולל שמונה שיעורי וידאו קצרים וקבצים נלווים.'),
 (2,'האם אפשר ללמוד בקצב שלי?','כן. אפשר לחזור לשיעורים ולשמור את ההתקדמות באזור הלמידה.');
