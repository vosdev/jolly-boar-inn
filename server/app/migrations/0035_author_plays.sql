-- How often the questions of each named author were asked (app/plays.py). Keyed by the credit
-- rather than the question, so editing a question keeps its author's count. No foreign key to
-- rooms, so cleanup deleting a room leaves what it counted.
create table author_plays (
    name  text primary key,
    plays integer not null
);
