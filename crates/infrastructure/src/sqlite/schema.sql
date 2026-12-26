CREATE TABLE workspace (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    id TEXT NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0)
) STRICT;

CREATE TABLE resumes (
    id TEXT PRIMARY KEY,
    initial_version_id TEXT NOT NULL,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    memo TEXT NOT NULL,
    posting TEXT CHECK (posting IS NULL OR json_type(posting) = 'object'),
    status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'interview', 'accepted', 'rejected')),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    FOREIGN KEY (id, initial_version_id) REFERENCES versions(resume_id, id) DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE versions (
    id TEXT PRIMARY KEY,
    resume_id TEXT NOT NULL REFERENCES resumes(id),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    created_at TEXT NOT NULL,
    source_record_id TEXT REFERENCES records(id),
    latest_record_id TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    UNIQUE (resume_id, id),
    FOREIGN KEY (id, latest_record_id) REFERENCES records(version_id, id) DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE drafts (
    version_id TEXT PRIMARY KEY REFERENCES versions(id),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    document TEXT NOT NULL CHECK (json_type(document) = 'object'),
    document_schema_version INTEGER NOT NULL DEFAULT 1 CHECK (document_schema_version > 0)
) STRICT;

CREATE TABLE records (
    sequence INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    version_id TEXT NOT NULL REFERENCES versions(id),
    parent_id TEXT,
    document TEXT NOT NULL CHECK (json_type(document) = 'object'),
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    document_schema_version INTEGER NOT NULL DEFAULT 1 CHECK (document_schema_version > 0),
    UNIQUE (version_id, id),
    FOREIGN KEY (version_id, parent_id) REFERENCES records(version_id, id)
) STRICT;

CREATE INDEX records_history ON records(version_id, sequence DESC);

CREATE TRIGGER immutable_record_update BEFORE UPDATE ON records
BEGIN
    SELECT RAISE(ABORT, 'immutable record');
END;
CREATE TRIGGER immutable_record_delete BEFORE DELETE ON records
BEGIN
    SELECT RAISE(ABORT, 'immutable record');
END;

CREATE TABLE submissions (
    sequence INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    record_id TEXT NOT NULL REFERENCES records(id),
    submitted_at TEXT NOT NULL
) STRICT;

CREATE INDEX submissions_record ON submissions(record_id);
