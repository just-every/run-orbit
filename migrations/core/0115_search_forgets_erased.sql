-- A search index used to keep the words of a deleted row until it next tidied itself, so the name of an erased person
-- could still be read in it, though no search found it. From now on the words go together with the row.
INSERT INTO record_search(record_search,rank) VALUES('secure-delete',1);
INSERT INTO timeline_search(timeline_search,rank) VALUES('secure-delete',1);
INSERT INTO record_search_fields(record_search_fields,rank) VALUES('secure-delete',1);
-- The words of whoever was erased before this go now: each index is written anew, without what was deleted.
INSERT INTO record_search(record_search) VALUES('optimize');
INSERT INTO timeline_search(timeline_search) VALUES('optimize');
INSERT INTO record_search_fields(record_search_fields) VALUES('optimize');
