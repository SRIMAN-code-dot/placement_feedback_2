const { defaults, reindex } = require('../../services/internships/geography');
module.exports = async function geographyMigration(c) {
  if ((await c.query('SELECT version FROM portal_migrations WHERE version=2'))[0].length) return;
  for (const [table, defs] of Object.entries({
    internship_revision: { geo_config: 'TEXT', geo_balance: 'TEXT' },
    internship_sources: { geo_tier: 'TINYINT DEFAULT 3', custom_interval: 'TINYINT DEFAULT 0' },
    internship_listings: {
      geo_city: 'VARCHAR(120)',
      geo_state: 'VARCHAR(120)',
      geo_country: 'VARCHAR(40)',
      geo_tier: 'TINYINT',
      geo_km: 'DOUBLE',
      geo_json: 'MEDIUMTEXT',
    },
  })) {
    const [cols] = await c.query('SHOW COLUMNS FROM ' + table);
    const add = Object.entries(defs)
      .filter(([key]) => !cols.some((x) => x.Field === key))
      .map(([key, type]) => 'ADD COLUMN ' + key + ' ' + type);
    if (add.length) await c.query('ALTER TABLE ' + table + ' ' + add.join(','));
  }
  for (const [name, cols] of Object.entries({
    regional: 'geo_country,geo_state,geo_city',
    nearest: 'geo_tier,available,lifecycle,geo_km',
    arrangement: 'work_mode,pay,available,lifecycle',
    city_filter: 'geo_city,geo_state,available',
  })) {
    if (!(await c.query('SHOW INDEX FROM internship_listings WHERE Key_name=?', [name]))[0].length)
      await c.query('CREATE INDEX ' + name + ' ON internship_listings(' + cols + ')');
  }
  await c.beginTransaction();
  await c.query('UPDATE internship_revision SET geo_config=?,rev=rev+1 WHERE id=1', [
    JSON.stringify(defaults),
  ]);
  await c.query(
    "UPDATE internship_sources SET geo_tier=CASE WHEN board='Youth4work / Coimbatore' OR board='SmartRecruiters / BoschGroup' THEN 0 WHEN board='Youth4work / Chennai' THEN 1 ELSE 3 END,custom_interval=IF(minutes=30,0,1)",
  );
  await c.query(
    'UPDATE internship_sources SET minutes=CASE geo_tier WHEN 0 THEN 15 WHEN 1 THEN 25 ELSE 90 END WHERE custom_interval=0',
  );
  await reindex(c, defaults);
  await c.query('INSERT INTO portal_migrations(version) VALUES(2)');
  await c.commit();
};
