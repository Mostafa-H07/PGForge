-- Final-exam practice data. Safe to re-run: it only touches the company_final schema.
DROP SCHEMA IF EXISTS company_final CASCADE;
CREATE SCHEMA company_final;
SET search_path TO company_final;

-- Table and column names match the schema figure printed on the exam.
CREATE TABLE employee (
    fname VARCHAR(30) NOT NULL, minit CHAR(1), lname VARCHAR(30) NOT NULL,
    ssn CHAR(9) PRIMARY KEY, bdate DATE, address VARCHAR(80),
    sex CHAR(1) NOT NULL CHECK (sex IN ('M','F')),
    salary INT NOT NULL,
    superssn CHAR(9) REFERENCES employee(ssn), dno INT
);
CREATE TABLE department (
    dname VARCHAR(40) NOT NULL UNIQUE, dnumber INT PRIMARY KEY,
    mgrssn CHAR(9) REFERENCES employee(ssn), mgrstartdate DATE
);
ALTER TABLE employee ADD FOREIGN KEY (dno) REFERENCES department(dnumber);
CREATE TABLE dept_locations (
    dnumber INT REFERENCES department(dnumber), dlocation VARCHAR(40),
    PRIMARY KEY (dnumber, dlocation)
);
CREATE TABLE project (
    pname VARCHAR(40) NOT NULL UNIQUE, pnumber INT PRIMARY KEY,
    plocation VARCHAR(40), dnum INT NOT NULL REFERENCES department(dnumber)
);
CREATE TABLE works_on (
    essn CHAR(9) REFERENCES employee(ssn), pno INT REFERENCES project(pnumber),
    hours NUMERIC(4,1), PRIMARY KEY (essn, pno)
);
CREATE TABLE dependent (
    essn CHAR(9) REFERENCES employee(ssn), dependent_name VARCHAR(30),
    sex CHAR(1) NOT NULL CHECK (sex IN ('M','F')), bdate DATE, relationship VARCHAR(20),
    PRIMARY KEY (essn, dependent_name)
);

INSERT INTO department (dname, dnumber) VALUES
('Headquarters',1),('Administration',4),('Research',5),('Production',7),('Legal',8),('Quality',9);

INSERT INTO employee (ssn,fname,minit,lname,sex,salary,superssn,dno,bdate,address) VALUES
('100000101','James','E','Borg','M',55000,NULL,1,'1967-11-10','Houston'),
('100000102','Franklin','T','Wong','M',40000,'100000101',5,'1975-12-08','Houston'),
('100000103','Jennifer','S','Wallace','F',43000,'100000101',4,'1971-06-20','Bellaire'),
('100000104','John','B','Smith','M',30000,'100000102',5,'1985-01-09','Houston'),
('100000105','Ramesh','K','Narayan','M',38000,'100000102',5,'1982-09-15','Humble'),
('100000106','Joyce','A','English','F',25000,'100000102',5,'1992-07-31','Houston'),
('100000107','Mona','H','Adel','F',41000,'100000101',7,'1980-03-02','Cairo'),
('100000108','Fady','R','Nabil','M',36000,'100000101',1,'1983-05-17','Cairo'),
('100000109','Sara','M','Ali','F',28000,'100000104',5,'1993-02-11','Giza'),
('100000110','Omar','F','Hany','M',27000,'100000104',7,'1991-08-23','Giza'),
('100000111','Sara','K','Ali','F',26000,'100000109',4,'1995-10-05','Cairo'),
('100000112','Karim','W','Samy','M',24000,'100000110',7,'1996-01-30','Cairo'),
('100000113','Laila','N','Fathy','F',23000,'100000112',7,'1994-12-12','Giza'),
('100000114','Hoda','G','Zaki','F',22000,'100000113',5,'1997-07-07','Giza'),
('100000115','John','P','Adams','M',43000,'100000103',4,'1981-04-04','Spring'),
('100000116','Peter','L','Smith','M',29000,'100000115',4,'1990-06-16','Spring'),
('100000117','Nadia','M','Hassan','F',32000,'100000115',NULL,'1994-04-12','Giza'),
('100000118','Nour','T','Tarek','M',26000,'100000107',7,'1992-09-09','Cairo'),
('100000119','Dina','S','Lotfy','F',34000,'100000107',7,'1988-11-21','Cairo'),
('100000120','Rania','Y','Kamel','F',39000,'100000101',9,'1984-02-28','Cairo');

UPDATE department SET mgrssn = m.s, mgrstartdate = '2020-01-01'
FROM (VALUES (1,'100000101'),(4,'100000103'),(5,'100000102'),(7,'100000107'),(8,'100000108'),(9,'100000120')) AS m(d,s)
WHERE dnumber = m.d;

INSERT INTO dept_locations VALUES
(1,'Houston'),(4,'Stafford'),(5,'Bellaire'),(5,'Sugarland'),(5,'Houston'),(7,'Cairo'),(8,'Giza'),(9,'Cairo');

INSERT INTO project (pname,pnumber,plocation,dnum) VALUES
('ProductX',1,'Bellaire',5),('ProductY',2,'Sugarland',5),('st1',3,'Houston',5),('st2',4,'Houston',5),
('Computerization',10,'Stafford',4),('Reorganization',20,'Houston',1),
('LineA',40,'Cairo',7),('LineB',41,'Cairo',7),('Archive',50,'Giza',8);

INSERT INTO works_on (essn,pno,hours) VALUES
('100000101',20,NULL),
('100000102',1,10),('100000102',2,10),('100000102',3,10),('100000102',4,5),('100000102',20,10),
('100000103',10,20),('100000103',20,15),
('100000104',1,32.5),('100000104',2,7.5),('100000104',3,25),('100000104',4,22),
('100000105',3,40),('100000105',4,15),
('100000106',1,20),('100000106',2,20),
('100000107',40,12),('100000107',41,15),
('100000108',20,12),('100000108',3,8),('100000108',4,6),
('100000109',3,21),('100000109',4,30),
('100000110',40,30),('100000110',41,11),
('100000111',1,15),('100000111',3,30),('100000111',4,30),
('100000112',40,25),('100000113',41,40),('100000114',3,25),
('100000115',10,30),('100000116',10,35),
('100000118',40,15),('100000118',41,NULL),
('100000119',40,20),('100000119',41,8),
('100000120',40,20),('100000120',41,20);

INSERT INTO dependent (essn,dependent_name,sex,bdate,relationship) VALUES
('100000102','Alice','F','2006-04-05','Daughter'),('100000102','Theodore','M','2003-10-25','Son'),('100000102','Joy','F','1978-05-03','Spouse'),
('100000103','Abner','M','1962-02-28','Spouse'),
('100000104','John','M','2008-01-04','Son'),('100000104','Alice','F','2010-12-30','Daughter'),('100000104','Elizabeth','F','1987-05-05','Spouse'),
('100000106','Joyce','F','2018-03-03','Daughter'),
('100000107','Mona','F','2012-06-06','Daughter'),('100000107','Adam','M','2009-09-19','Son'),('100000107','Yasmin','F','2015-01-15','Daughter'),
('100000109','Lina','F','2019-05-05','Daughter'),('100000111','Jana','F','2020-08-08','Daughter'),
('100000113','Malak','F','2018-07-01','Daughter'),('100000113','Tamer','M','1990-10-10','Spouse'),
('100000118','Nour','F','2021-11-11','Daughter'),
('100000119','Farah','F','2014-04-14','Daughter'),('100000119','Habiba','F','2016-02-20','Daughter'),
('100000120','Salma','F','2013-03-13','Daughter');

GRANT USAGE ON SCHEMA company_final TO sandbox_runner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA company_final TO sandbox_runner;
RESET search_path;
