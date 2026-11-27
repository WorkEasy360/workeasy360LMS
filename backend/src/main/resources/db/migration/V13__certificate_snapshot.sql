-- Certificates keep what was true when they were issued (development note §8.1): the course title at issue, the
-- issuing academy and the enrolment that completed. Renaming a course later must not rewrite a certificate.
-- Existing rows are NOT backfilled from today's course titles: those aren't proof of the title at issue, so older
-- certificates keep showing the live title until a verifiable source is used to repair them.
alter table certificates add column course_title varchar(300);
alter table certificates add column issuer_name varchar(200);
alter table certificates add column enrollment_id varchar(40);
