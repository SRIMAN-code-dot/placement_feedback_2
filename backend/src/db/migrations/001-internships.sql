CREATE TABLE IF NOT EXISTS internship_sources (
 board VARCHAR(150) PRIMARY KEY, provider VARCHAR(40) NOT NULL, config TEXT NOT NULL,
 enabled TINYINT NOT NULL DEFAULT 0, permission VARCHAR(240) NOT NULL DEFAULT '',
 minutes INT NOT NULL DEFAULT 30, failures INT NOT NULL DEFAULT 0,
 last_ok BIGINT, checkpoint MEDIUMTEXT, health VARCHAR(40) DEFAULT 'new'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_jobs (
 board VARCHAR(150) PRIMARY KEY, due BIGINT NOT NULL, lease_until BIGINT NOT NULL DEFAULT 0,
 token CHAR(36), dead TINYINT DEFAULT 0, INDEX ready(dead,due,lease_until),
 FOREIGN KEY(board) REFERENCES internship_sources(board)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_sync_runs (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, board VARCHAR(150) NOT NULL, started BIGINT NOT NULL,
 finished BIGINT, outcome VARCHAR(40), found INT DEFAULT 0, detail VARCHAR(200),
 INDEX by_board(board,started), INDEX recent(started)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_source_refs (
 board VARCHAR(150) NOT NULL, external_id CHAR(64) NOT NULL, job_id CHAR(64) NOT NULL,
 last_seen BIGINT NOT NULL, misses INT DEFAULT 0, PRIMARY KEY(board,external_id),
 INDEX provenance(job_id,last_seen), FOREIGN KEY(job_id) REFERENCES internship_listings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_tags (
 job_id CHAR(64) NOT NULL, kind VARCHAR(24) NOT NULL, tag VARCHAR(128) NOT NULL,
 PRIMARY KEY(job_id,kind,tag), INDEX facet(kind,tag,job_id), FOREIGN KEY(job_id) REFERENCES internship_listings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_role_mappings (
 department VARCHAR(80) PRIMARY KEY, keywords TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_preferences (
 user_id INT PRIMARY KEY, prefs TEXT NOT NULL, updated BIGINT NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_saved (
 user_id INT NOT NULL, job_id CHAR(64) NOT NULL, saved BIGINT NOT NULL,
 PRIMARY KEY(user_id,job_id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(job_id) REFERENCES internship_listings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_events (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, job_id CHAR(64) NOT NULL, actor INT,
 stage VARCHAR(32) NOT NULL, evidence VARCHAR(32) NOT NULL, note VARCHAR(400) DEFAULT '',
 created DATETIME(3) NOT NULL, INDEX timeline(user_id,job_id,id), INDEX totals(stage,created),
 FOREIGN KEY(user_id,job_id) REFERENCES internship_applications(user_id,job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_documents (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, job_id CHAR(64) NOT NULL,
 kind VARCHAR(16) NOT NULL, pdf MEDIUMBLOB NOT NULL, digest CHAR(64) NOT NULL,
 decision VARCHAR(20) DEFAULT 'pending', reviewer INT, reason VARCHAR(400), reviewed BIGINT, uploaded BIGINT,
 INDEX pending(decision,id), INDEX versions(user_id,job_id,kind,id),
 FOREIGN KEY(user_id,job_id) REFERENCES internship_applications(user_id,job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_audit (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, actor INT, action VARCHAR(60), target VARCHAR(180), note VARCHAR(400),
 created DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX audit_target(target,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_reports (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, job_id CHAR(64) NOT NULL,
 reason VARCHAR(400), resolved TINYINT DEFAULT 0, created DATETIME DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY report(user_id,job_id), FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(job_id) REFERENCES internship_listings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS registration_codes (
 email VARCHAR(190) PRIMARY KEY, digest CHAR(64), expires BIGINT, attempts INT DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS internship_revision (id INT PRIMARY KEY, rev BIGINT DEFAULT 1);
INSERT IGNORE INTO internship_revision(id) VALUES (1);
