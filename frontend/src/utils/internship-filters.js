export const departments = {
  CSE:'Computer Science and Engineering', ECE:'Electronics and Communication Engineering',
  EEE:'Electrical and Electronics Engineering', Mechanical:'Mechanical Engineering',
  Civil:'Civil Engineering', 'AI-DS':'Artificial Intelligence and Data Science',
  ICE:'Instrumentation and Control Engineering', 'EC-VLSI':'EC with VLSI',
};

const normalize = value => String(value || '').normalize('NFKC').toLowerCase()
  .replace(/&/g,' and ').replace(/\bbangalore\b/g,'bengaluru').replace(/\bgurgaon\b/g,'gurugram')
  .replace(/\bkovai\b/g,'coimbatore').replace(/\binternships?\b/g,'intern')
  .replace(/[^a-z0-9+#]+/g,' ').trim();

export function profileDepartment(value) {
  const key = normalize(value).replace(/^(b e |be |b tech |btech )/,'').replaceAll(' ','');
  const alias = {mech:'Mechanical',vlsi:'EC-VLSI',ecevlsi:'EC-VLSI',aiandds:'AI-DS',
    artificialintelligencedatascience:'AI-DS',instrumentation:'ICE',computerscience:'CSE'};
  return Object.keys(departments).find(d=>[d,departments[d]].some(s=>normalize(s).replaceAll(' ','')===key)) || alias[key] || '';
}

export function available(job, now=Date.now()) {
  return (!job.expires || job.expires>now) && (job.source==='Campus' || job.lastSeen>now-21600000);
}

export function regions(job) {
  const tags = [];
  if (/\bcoimbatore\b/i.test(job.location)) tags.push('Coimbatore');
  if (job.tamilNadu || /\b(tamil nadu|chennai|coimbatore|madurai|tiruchirappalli|krishnagiri|tiruppur|erode|vellore|hosur|salem|tirunelveli)\b/i.test(job.location)) tags.push('Tamil Nadu');
  if (job.mode==='Remote' || /\b(remote|work from home)\b/i.test(job.location)) tags.push('Remote in India');
  return tags;
}

export function indexRow(job,record) {
  const status = record ? record.completed_at ? 'Completed' : record.confirmed_at ? 'Confirmed' : 'Applied' : '';
  const depts = job.departments || [];
  const region = regions(job);
  const content = normalize([job.title,job.company,job.location,job.mode,job.source,job.team,...region,
    ...(job.skills || []),...depts,...depts.map(d=>departments[d]),record?.name,record?.login,record?.department,record?.batch].join(' '));
  return {job,record,content,values:{department:depts,region,role:[job.title],company:[job.company],
    pay:[job.pay],stage:[status],review:[job.review]}};
}

// Each option counts records matching all the other filters.
export function filterRows(rows,query,selection) {
  const words=normalize(query).split(' ').filter(Boolean);
  const keys=Object.keys(selection);
  const counts=Object.fromEntries(keys.map(k=>[k,new Map()]));
  const matches=[],searched=[];
  for (const row of rows) {
    if (!words.every(word=>word && word.length<=2 ? row.content.split(' ').includes(word) : row.content.includes(word))) continue;
    searched.push(row);
    const misses=keys.filter(k=>selection[k] && !row.values[k].includes(selection[k]));
    if (!misses.length) matches.push(row);
    for (const key of keys) {
      if (misses.length && !(misses.length===1 && misses[0]===key)) continue;
      for(const value of ['',...row.values[key].filter(Boolean)]) counts[key].set(value,(counts[key].get(value)||0)+1);
    }
  }
  return {matches,counts,searched};
}
