Read the attached DEXA scan PDF and return only the raw measurements as JSON.
Use null for anything not printed. Include a confidence from 0 to 1 for each field.
Do not interpret, grade, or invent a value.

Fields:
- scan date, provider, patient sex, date of birth, height (cm), weight (kg)
- total mass, total fat mass, total lean mass, bone mineral content (g), total body fat %
- arm and leg lean mass, left and right (g)
- android fat %, gynoid fat %, android/gynoid ratio if printed
- visceral fat mass (g) and volume if printed
- lumbar spine total BMD, t-score, z-score
- hip (total or femoral neck, with side) BMD, t-score, z-score
- any FFMI, FMI, RSMI or BMI value printed on the report
