CREATE SCHEMA IF NOT EXISTS company;

CREATE TABLE company.department (
    dnumber INT PRIMARY KEY,
    dname VARCHAR(50) NOT NULL UNIQUE,
    mgr_ssn CHAR(9) NULL,
    mgr_start_date DATE NULL
);

CREATE TABLE company.employee (
    ssn CHAR(9) PRIMARY KEY,
    fname VARCHAR(30) NOT NULL,
    minit CHAR(1) NULL,
    lname VARCHAR(30) NOT NULL,
    bdate DATE NOT NULL,
    address VARCHAR(120) NULL,
    sex CHAR(1) NOT NULL CHECK (sex IN ('M', 'F')),
    salary NUMERIC(10, 2) NOT NULL,
    super_ssn CHAR(9) NULL REFERENCES company.employee(ssn),
    dno INT NULL REFERENCES company.department(dnumber)
);

ALTER TABLE company.department
    ADD CONSTRAINT fk_dept_manager
    FOREIGN KEY (mgr_ssn) REFERENCES company.employee(ssn);

CREATE TABLE company.dept_locations (
    dnumber INT NOT NULL REFERENCES company.department(dnumber),
    dlocation VARCHAR(50) NOT NULL,
    PRIMARY KEY (dnumber, dlocation)
);

CREATE TABLE company.project (
    pnumber INT PRIMARY KEY,
    pname VARCHAR(60) NOT NULL UNIQUE,
    plocation VARCHAR(50) NOT NULL,
    dnum INT NOT NULL REFERENCES company.department(dnumber)
);

CREATE TABLE company.works_on (
    essn CHAR(9) NOT NULL REFERENCES company.employee(ssn),
    pno INT NOT NULL REFERENCES company.project(pnumber),
    hours NUMERIC(5, 1) NULL,
    PRIMARY KEY (essn, pno)
);

CREATE TABLE company.dependent (
    essn CHAR(9) NOT NULL REFERENCES company.employee(ssn),
    dependent_name VARCHAR(50) NOT NULL,
    sex CHAR(1) NOT NULL CHECK (sex IN ('M', 'F')),
    bdate DATE NOT NULL,
    relationship VARCHAR(30) NOT NULL,
    PRIMARY KEY (essn, dependent_name)
);

-- Seed Departments (Dept 2 has 0 employees; Dept 5 has multiple locations)
INSERT INTO company.department (dnumber, dname, mgr_ssn, mgr_start_date) VALUES
(1, 'Headquarters', NULL, '2018-06-19'),
(2, 'Legal', NULL, '2022-01-10'),
(4, 'Administration', NULL, '2020-01-01'),
(5, 'Research', NULL, '2019-05-22');

-- Seed Employees (James Borg is top boss with super_ssn = NULL; Nadia has dno = NULL)
INSERT INTO company.employee (ssn, fname, minit, lname, bdate, address, sex, salary, super_ssn, dno) VALUES
('888665555', 'James', 'E', 'Borg', '1967-11-10', '450 Stone, Houston, TX', 'M', 55000, NULL, 1),
('333445555', 'Franklin', 'T', 'Wong', '1975-12-08', '638 Voss, Houston, TX', 'M', 40000, '888665555', 5),
('987654321', 'Jennifer', 'S', 'Wallace', '1971-06-20', '291 Berry, Bellaire, TX', 'F', 43000, '888665555', 4),
('123456789', 'John', 'B', 'Smith', '1985-01-09', '731 Fondren, Houston, TX', 'M', 30000, '333445555', 5),
('666884444', 'Ramesh', 'K', 'Narayan', '1982-09-15', '975 Fire Oak, Humble, TX', 'M', 38000, '333445555', 5),
('453453453', 'Joyce', 'A', 'English', '1992-07-31', '5631 Rice, Houston, TX', 'F', 25000, '333445555', 5),
('999887777', 'Alicia', 'J', 'Zelaya', '1988-01-19', '3321 Castle, Spring, TX', 'F', 25000, '987654321', 4),
('987987987', 'Ahmad', 'V', 'Jabbar', '1989-03-29', '980 Dallas, Houston, TX', 'M', 25000, '987654321', 4),
('111223333', 'Nadia', 'M', 'Hassan', '1994-04-12', '12 Nile St, Giza', 'F', 32000, '888665555', NULL);

UPDATE company.department SET mgr_ssn = '888665555' WHERE dnumber = 1;
UPDATE company.department SET mgr_ssn = '987654321' WHERE dnumber = 4;
UPDATE company.department SET mgr_ssn = '333445555' WHERE dnumber = 5;

INSERT INTO company.dept_locations (dnumber, dlocation) VALUES
(1, 'Houston'),
(4, 'Stafford'),
(5, 'Bellaire'),
(5, 'Sugarland'),
(5, 'Houston');

-- Projects (Dept 5 controls 3 projects: 1, 2, 3; Dept 4 controls 2 projects: 10, 30; Dept 1 controls 1: 20)
INSERT INTO company.project (pnumber, pname, plocation, dnum) VALUES
(1, 'ProductX', 'Bellaire', 5),
(2, 'ProductY', 'Sugarland', 5),
(3, 'ProductZ', 'Houston', 5),
(10, 'Computerization', 'Stafford', 4),
(20, 'Reorganization', 'Houston', 1),
(30, 'Newbenefits', 'Stafford', 4);

-- Works_On:
-- John Smith (123456789) works on ALL Dept 5 projects (1, 2, 3) -> relational division test case!
-- Franklin Wong (333445555) works on 2, 3, 10, 20
-- Joyce English (453453453) works on 1, 2
-- Ramesh Narayan (666884444) works on 3
-- Alicia Zelaya (999887777) works on 30, 10 (ALL Dept 4 projects!)
-- Ahmad Jabbar (987987987) works on 10, 30 (ALL Dept 4 projects!)
-- Jennifer Wallace (987654321) works on 30, 20
-- James Borg (888665555) works on 20 (hours IS NULL edge case!)
-- Nadia Hassan (111223333) works on 0 projects
INSERT INTO company.works_on (essn, pno, hours) VALUES
('123456789', 1, 20.0),
('123456789', 2, 10.0),
('123456789', 3, 10.0),
('666884444', 3, 40.0),
('453453453', 1, 20.0),
('453453453', 2, 20.0),
('333445555', 2, 10.0),
('333445555', 3, 10.0),
('333445555', 10, 10.0),
('333445555', 20, 10.0),
('999887777', 30, 30.0),
('999887777', 10, 10.0),
('987987987', 10, 35.0),
('987987987', 30, 5.0),
('987654321', 30, 20.0),
('987654321', 20, 15.0),
('888665555', 20, NULL);

-- Dependents (Franklin has 3; John Smith has 4, including a son also named 'John'; Jennifer has 1; others have 0)
INSERT INTO company.dependent (essn, dependent_name, sex, bdate, relationship) VALUES
('333445555', 'Alice', 'F', '2006-04-05', 'Daughter'),
('333445555', 'Theodore', 'M', '2003-10-25', 'Son'),
('333445555', 'Joy', 'F', '1978-05-03', 'Spouse'),
('987654321', 'Abner', 'M', '1962-02-28', 'Spouse'),
('123456789', 'Michael', 'M', '2008-01-04', 'Son'),
('123456789', 'Alice', 'F', '2008-12-30', 'Daughter'),
('123456789', 'Elizabeth', 'F', '1987-05-05', 'Spouse'),
('123456789', 'John', 'M', '2011-06-17', 'Son');

-- Deterministic expansion of company.employee & company.works_on for realistic volume
INSERT INTO company.employee (ssn, fname, minit, lname, bdate, address, sex, salary, super_ssn, dno)
SELECT
    LPAD((700000000 + g)::text, 9, '0'),
    'Emp' || g,
    CHR(65 + (g % 26)),
    'Staff' || ((g % 15) + 1),
    DATE '1975-01-01' + ((g * 97) % 8500),
    (100 + g) || ' Tech Park, Houston, TX',
    CASE WHEN g % 2 = 0 THEN 'F' ELSE 'M' END,
    24000 + ((g * 1350) % 32000),
    CASE WHEN g % 2 = 0 THEN '333445555' ELSE '987654321' END,
    CASE WHEN g % 11 = 0 THEN NULL WHEN g % 2 = 0 THEN 5 ELSE 4 END
FROM generate_series(1, 45) AS g;

INSERT INTO company.works_on (essn, pno, hours)
SELECT
    LPAD((700000000 + g)::text, 9, '0'),
    CASE (g % 5)
        WHEN 0 THEN 1
        WHEN 1 THEN 2
        WHEN 2 THEN 10
        WHEN 3 THEN 20
        ELSE 30
    END,
    5.0 + ((g * 3) % 30)
FROM generate_series(1, 45) AS g
WHERE g % 7 <> 0;

-- Deepen the hierarchy under Franklin Wong (applied after the insert so every supervisor exists):
--   Franklin -> Smith / Narayan / English -> Emp2..Emp12 -> Emp14..Emp24 -> Emp26..Emp36
-- Emp38, Emp40, Emp42 and Emp44 keep reporting directly to Franklin.
UPDATE company.employee AS e
SET super_ssn = CASE
        WHEN g <= 12 AND g % 6 = 0 THEN '123456789'
        WHEN g <= 12 AND g % 6 = 2 THEN '666884444'
        WHEN g <= 12 THEN '453453453'
        ELSE LPAD((700000000 + g - 12)::text, 9, '0')
    END
FROM generate_series(2, 36, 2) AS g
WHERE e.ssn = LPAD((700000000 + g)::text, 9, '0');

GRANT USAGE ON SCHEMA company TO sandbox_runner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA company TO sandbox_runner;
