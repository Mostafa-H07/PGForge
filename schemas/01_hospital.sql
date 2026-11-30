CREATE SCHEMA hospital;

CREATE TABLE hospital.departments (
    department_id INT PRIMARY KEY,
    department_name VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE hospital.doctors (
    doctor_id INT PRIMARY KEY,
    doctor_name VARCHAR(100) NOT NULL,
    salary NUMERIC(10,2) NOT NULL,
    department_id INT NULL REFERENCES hospital.departments(department_id),
    supervisor_id INT NULL REFERENCES hospital.doctors(doctor_id)
);

CREATE TABLE hospital.patients (
    patient_id INT PRIMARY KEY,
    patient_name VARCHAR(100) NOT NULL,
    city VARCHAR(60) NULL,
    age INT NOT NULL
);

CREATE TABLE hospital.appointments (
    appointment_id SERIAL PRIMARY KEY,
    patient_id INT NOT NULL REFERENCES hospital.patients(patient_id),
    doctor_id INT NOT NULL REFERENCES hospital.doctors(doctor_id),
    visit_date DATE NOT NULL
);

INSERT INTO hospital.departments (department_id, department_name) VALUES
    (1, 'Cardiology'),
    (2, 'Neurology'),
    (3, 'Pediatrics'),
    (4, 'Dermatology');

INSERT INTO hospital.doctors (doctor_id, doctor_name, salary, department_id, supervisor_id) VALUES
    (1, 'Dr. Morgan Lee', 180000.00, NULL, NULL),
    (2, 'Dr. Priya Shah', 145000.00, 1, 1),
    (3, 'Dr. Alex Chen', 145000.00, 2, 1),
    (4, 'Dr. Sam Rivera', 132000.00, 3, 2),
    (5, 'Dr. Taylor Kim', 138000.00, 3, 3);

INSERT INTO hospital.doctors (doctor_id, doctor_name, salary, department_id, supervisor_id)
SELECT doctor_id,
       'Dr. PGForge ' || doctor_id,
       (100000 + (doctor_id - 6) * 1250)::NUMERIC(10,2),
       ((doctor_id - 6) % 3) + 1,
       1
FROM generate_series(6, 25) AS generated(doctor_id);

INSERT INTO hospital.patients (patient_id, patient_name, city, age) VALUES
    (1, 'Jordan Blake', 'Boston', 35),
    (2, 'Casey Morgan', 'Boston', 50),
    (3, 'Riley Patel', 'Boston', 40),
    (4, 'Avery Brooks', 'Seattle', 20),
    (5, 'Quinn Davis', NULL, 60);

INSERT INTO hospital.patients (patient_id, patient_name, city, age)
SELECT patient_id,
       'Patient ' || LPAD(patient_id::TEXT, 3, '0'),
       CASE patient_id % 5
           WHEN 0 THEN 'Boston'
           WHEN 1 THEN 'Seattle'
           WHEN 2 THEN 'Chicago'
           WHEN 3 THEN 'Denver'
           ELSE 'Austin'
       END,
       20 + ((patient_id * 7) % 61)
FROM generate_series(6, 120) AS generated(patient_id);

INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date) VALUES
    (1, 1, '2025-01-03'),
    (1, 2, '2025-01-05'),
    (1, 3, '2025-01-07'),
    (1, 4, '2025-01-09'),
    (1, 5, '2025-01-11'),
    (2, 2, '2025-02-01'),
    (2, 3, '2025-02-03'),
    (3, 2, '2025-02-10'),
    (3, 3, '2025-02-12'),
    (4, 2, '2025-03-01'),
    (4, 3, '2025-03-03');

INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date)
SELECT CASE
           WHEN sequence_number <= 23 AND ((sequence_number - 1) % 23) >= 3 THEN 1
           ELSE 6 + ((sequence_number * 17) % 115)
       END,
       CASE ((sequence_number - 1) % 23)
           WHEN 0 THEN 1
           WHEN 1 THEN 4
           WHEN 2 THEN 5
           ELSE ((sequence_number - 1) % 23) + 3
       END,
       DATE '2025-01-01' + ((sequence_number * 11) % 730)
FROM generate_series(1, 307) AS generated(sequence_number);

INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date)
SELECT 6 + ((sequence_number * 13) % 115),
       CASE WHEN sequence_number <= 16 THEN 2 ELSE 3 END,
       DATE '2025-01-01' + ((sequence_number * 17) % 730)
FROM generate_series(1, 32) AS generated(sequence_number);

CREATE ROLE sandbox_runner LOGIN PASSWORD 'runner_pass';
GRANT CONNECT ON DATABASE pgforge_sandbox TO sandbox_runner;
GRANT USAGE ON SCHEMA hospital TO sandbox_runner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA hospital TO sandbox_runner;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA hospital TO sandbox_runner;
