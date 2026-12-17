-- ============================================================
--  APEX PORTAL - MySQL schema
--  Run this whole file in MySQL Workbench (lightning-bolt icon).
-- ============================================================

CREATE DATABASE IF NOT EXISTS apex_portal
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE apex_portal;

-- ---------- Departments ----------
CREATE TABLE IF NOT EXISTS departments (
  id   INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT IGNORE INTO departments (name) VALUES
  ('MS/NS1'),
  ('QA'),
  ('PMG'),
  ('D&E-CS'),
  ('D&E-SS'),
  ('Finance');

-- ---------- Users ----------
-- role 'admin'  : exactly one person, can see every department (department_id is NULL)
-- role 'user'   : belongs to one department
-- Passwords are stored as bcrypt hashes, never as plain text.
CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role          ENUM('admin','user') NOT NULL DEFAULT 'user',
  department_id INT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_department
    FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

-- ---------- Documents (uploaded Word files) ----------
-- html_content holds the editable version of the .docx.
-- The original file is kept on disk (backend/uploads) as stored_filename.
CREATE TABLE IF NOT EXISTS documents (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  title             VARCHAR(200) NOT NULL,
  original_filename VARCHAR(255) NOT NULL,
  stored_filename   VARCHAR(100) NOT NULL,
  html_content      LONGTEXT NOT NULL,
  department_id     INT NOT NULL,
  uploaded_by       INT NULL,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_docs_department FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_docs_user       FOREIGN KEY (uploaded_by)   REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Only one admin account is allowed (enforced in code as well).
-- The admin and the default department users are created by:  npm run seed
