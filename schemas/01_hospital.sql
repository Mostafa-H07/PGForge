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
    (1, 'Jordan Blake', 'Cairo', 35),
    (2, 'Casey Morgan', 'Cairo', 50),
    (3, 'Riley Patel', 'Cairo', 40),
    (4, 'Avery Brooks', 'Alexandria', 20),
    (5, 'Quinn Davis', NULL, 60);

-- Cairo only receives patients aged 55 or younger, so "older than every Cairo patient"
-- (hosp-sub-03) has a non-empty answer that is smaller than the table.
INSERT INTO hospital.patients (patient_id, patient_name, city, age)
SELECT patient_id,
       'Patient ' || LPAD(patient_id::TEXT, 3, '0'),
       CASE
           WHEN patient_id % 5 = 0 AND age <= 55 THEN 'Cairo'
           WHEN patient_id % 5 = 1 THEN 'Giza'
           WHEN patient_id % 5 = 2 THEN 'Alexandria'
           WHEN patient_id % 5 = 3 THEN 'Mansoura'
           ELSE 'Tanta'
       END,
       age
FROM (
    SELECT patient_id, 20 + ((patient_id * 7) % 61) AS age
    FROM generate_series(6, 120) AS generated(patient_id)
) AS generated_patients;

-- Fixture patients: repeat visitors loyal to one doctor, a single-visit patient,
-- and a second zero-visit patient (Quinn Davis, patient 5, is the other one).
INSERT INTO hospital.patients (patient_id, patient_name, city, age) VALUES
    (121, 'Harper Adel', 'Mansoura', 44),
    (122, 'Rowan Samir', 'Tanta', 31),
    (123, 'Skyler Nabil', 'Alexandria', 27),
    (124, 'Reese Fathy', 'Mansoura', 63);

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

-- Relational-division fixtures:
--   * patient 2 sees every Cardiology doctor (but not every doctor), so hosp-div-01 and
--     hosp-div-02 have different answers. Patient 1 sees every doctor.
--   * doctor 2 sees every Giza patient (hosp-div-03). Doctor 3 gets the same number of extra
--     visits from Alexandria so doctors 2 and 3 stay tied for the most appointments.
INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date)
SELECT 2, d.doctor_id, DATE '2025-04-01' + d.doctor_id
FROM hospital.doctors d
WHERE d.department_id = 1 AND d.doctor_id <> 2;

INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date)
SELECT p.patient_id,
       CASE p.city WHEN 'Giza' THEN 2 ELSE 3 END,
       DATE '2025-06-01' + (p.patient_id * 3) % 200
FROM hospital.patients p
WHERE p.patient_id BETWEEN 6 AND 120
  AND p.city IN ('Giza', 'Alexandria');

-- Patients 121 and 122 only ever see one doctor; 123 has a single visit; 124 has none.
INSERT INTO hospital.appointments (patient_id, doctor_id, visit_date) VALUES
    (121, 10, '2025-05-02'),
    (121, 10, '2025-09-14'),
    (121, 10, '2026-01-20'),
    (122, 4, '2025-07-08'),
    (122, 4, '2025-07-08'),
    (123, 12, '2025-08-19');

GRANT USAGE ON SCHEMA hospital TO sandbox_runner;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA hospital TO sandbox_runner;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA hospital TO sandbox_runner;
