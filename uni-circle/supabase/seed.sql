-- Starter list of UK universities and their email domains.
--
-- To add one: copy a line, change the name and domains, and run
--   supabase db reset            (local)
-- or paste the insert into the SQL editor (hosted). Re-running is safe:
-- existing names get their domains updated.
--
-- Subdomains match automatically: 'manchester.ac.uk' also accepts
-- 'student.manchester.ac.uk'. List a domain separately only when it isn't
-- a subdomain (e.g. Imperial's older 'ic.ac.uk').
insert into public.universities (name, email_domains) values
  ('University of Aberdeen',                 array['abdn.ac.uk']),
  ('University of Bath',                     array['bath.ac.uk']),
  ('University of Birmingham',               array['bham.ac.uk']),
  ('University of Bristol',                  array['bristol.ac.uk']),
  ('University of Cambridge',                array['cam.ac.uk']),
  ('Cardiff University',                     array['cardiff.ac.uk']),
  ('City St George''s, University of London', array['city.ac.uk', 'citystgeorges.ac.uk']),
  ('University of Dundee',                   array['dundee.ac.uk']),
  ('Durham University',                      array['durham.ac.uk']),
  ('University of East Anglia',              array['uea.ac.uk']),
  ('University of Edinburgh',                array['ed.ac.uk']),
  ('University of Exeter',                   array['exeter.ac.uk']),
  ('University of Glasgow',                  array['gla.ac.uk']),
  ('Heriot-Watt University',                 array['hw.ac.uk']),
  ('Imperial College London',                array['imperial.ac.uk', 'ic.ac.uk']),
  ('University of Kent',                     array['kent.ac.uk']),
  ('King''s College London',                 array['kcl.ac.uk']),
  ('Lancaster University',                   array['lancaster.ac.uk']),
  ('University of Leeds',                    array['leeds.ac.uk']),
  ('University of Leicester',                array['le.ac.uk']),
  ('University of Liverpool',                array['liverpool.ac.uk', 'liv.ac.uk']),
  ('London School of Economics',             array['lse.ac.uk']),
  ('Loughborough University',                array['lboro.ac.uk']),
  ('University of Manchester',               array['manchester.ac.uk']),
  ('Manchester Metropolitan University',     array['mmu.ac.uk']),
  ('Newcastle University',                   array['newcastle.ac.uk', 'ncl.ac.uk']),
  ('University of Nottingham',               array['nottingham.ac.uk']),
  ('Nottingham Trent University',            array['ntu.ac.uk']),
  ('University of Oxford',                   array['ox.ac.uk']),
  ('Queen Mary University of London',        array['qmul.ac.uk']),
  ('Queen''s University Belfast',            array['qub.ac.uk']),
  ('University of Reading',                  array['reading.ac.uk']),
  ('Royal Holloway, University of London',   array['rhul.ac.uk']),
  ('University of Sheffield',                array['sheffield.ac.uk']),
  ('University of Southampton',              array['soton.ac.uk']),
  ('University of St Andrews',               array['st-andrews.ac.uk']),
  ('University of Strathclyde',              array['strath.ac.uk']),
  ('University of Surrey',                   array['surrey.ac.uk']),
  ('University of Sussex',                   array['sussex.ac.uk']),
  ('Swansea University',                     array['swansea.ac.uk']),
  ('University College London',              array['ucl.ac.uk']),
  ('University of Warwick',                  array['warwick.ac.uk']),
  ('University of York',                     array['york.ac.uk'])
on conflict (name) do update set email_domains = excluded.email_domains;
