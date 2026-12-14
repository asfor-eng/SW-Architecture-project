-- Demo data matching the ui-prototype (run after init.sql).
INSERT INTO core.species (id, name) VALUES
    ('30000000-0000-4000-8000-000000000003', 'Cat');

INSERT INTO core.field_definitions
    (id, species_id, key, label, type, required, options, filterable, active, version)
VALUES
    ('40000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000001', 'kids', 'Good with kids', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000001', 'leash', 'Leash trained', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000001', 'energy', 'Energy level', 'enum', false, '["Calm", "Medium", "High"]', true, true, 1),
    ('40000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000003', 'kids', 'Good with kids', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000022', '30000000-0000-4000-8000-000000000003', 'litter', 'Litter trained', 'bool', false, NULL, true, true, 1),
    ('40000000-0000-4000-8000-000000000023', '30000000-0000-4000-8000-000000000003', 'indoor', 'Indoor only', 'bool', false, NULL, true, true, 1);

-- The original 'breed' and 'good_with_children' Dog fields are replaced by the prototype's fields.
UPDATE core.field_definitions SET active = false
WHERE id IN ('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002');

INSERT INTO core.animals (id, shelter_id, species_id, name, status, is_cleared, attributes) VALUES
    ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Nour', 'AVAILABLE', true,
     '{"breed":"Belgian Malinois","age":"3 years","sex":"Female","serial":"PP-A-0412","img":"https://images.dog.ceo/breeds/malinois/n02105162_6343.jpg","shelter":"Maadi Paws Shelter","intake":"12 Oct 2026","until":"14 Mar 2027","kids":true,"leash":true,"energy":"High"}'),
    ('50000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Zaatar', 'AVAILABLE', true,
     '{"breed":"Lhasa Apso","age":"5 years","sex":"Male","serial":"PP-A-0415","img":"https://images.dog.ceo/breeds/lhasa/n02098413_2199.jpg","shelter":"Giza Street Dogs Rescue","intake":"20 Oct 2026","until":"2 Apr 2027","kids":true,"leash":false,"energy":"Calm"}'),
    ('50000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Bobo', 'AVAILABLE', true,
     '{"breed":"Border Collie","age":"2 years","sex":"Male","serial":"PP-A-0417","img":"https://images.dog.ceo/breeds/collie-border/n02106166_1705.jpg","shelter":"Maadi Paws Shelter","intake":"24 Oct 2026","until":"24 Apr 2027","kids":true,"leash":true,"energy":"High"}'),
    ('50000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Fifi', 'AVAILABLE', true,
     '{"breed":"Papillon","age":"1 year","sex":"Female","serial":"PP-A-0421","img":"https://images.dog.ceo/breeds/papillon/n02086910_3455.jpg","shelter":"Giza Street Dogs Rescue","intake":"1 Nov 2026","until":"1 May 2027","kids":false,"leash":true,"energy":"Medium"}'),
    ('50000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Kamoun', 'AVAILABLE', false,
     '{"breed":"Coonhound","age":"4 years","sex":"Male","serial":"PP-A-0423","img":"https://images.dog.ceo/breeds/coonhound/n02089078_2478.jpg","shelter":"Giza Street Dogs Rescue","intake":"28 Nov 2026","kids":true,"leash":false,"energy":"Medium"}'),
    ('50000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'Mishmish', 'AVAILABLE', true,
     '{"breed":"Domestic shorthair","age":"2 years","sex":"Female","serial":"PP-A-0426","img":"https://cdn2.thecatapi.com/images/b8e.jpg","shelter":"Heliopolis Cat House","intake":"3 Nov 2026","until":"3 May 2027","kids":true,"litter":true,"indoor":true}'),
    ('50000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'Loz', 'AVAILABLE', true,
     '{"breed":"Domestic shorthair","age":"1 year","sex":"Male","serial":"PP-A-0429","img":"https://cdn2.thecatapi.com/images/2ij.jpg","shelter":"Heliopolis Cat House","intake":"10 Nov 2026","until":"10 May 2027","kids":true,"litter":true,"indoor":false}'),
    ('50000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'Simsim', 'AVAILABLE', false,
     '{"breed":"Domestic longhair","age":"6 years","sex":"Female","serial":"PP-A-0431","img":"https://cdn2.thecatapi.com/images/abt.jpg","shelter":"Maadi Paws Shelter","intake":"30 Nov 2026","kids":false,"litter":true,"indoor":true}');

INSERT INTO medical.medical_records (id, animal_id, vet_id, type, details, record_date) VALUES
    ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'VACCINATION', 'Rabies, 1-year vaccine', '2026-10-18'),
    ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'VACCINATION', 'DHPP booster', '2026-10-18'),
    ('60000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'TREATMENT', 'Deworming, 2 tablets, no side effects', '2026-11-02');
INSERT INTO medical.health_clearances (id, animal_id, vet_id, cleared, issued_at, valid_until) VALUES
    ('61000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', true, '2026-11-14', '2027-03-14');
