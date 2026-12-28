const { createHash } = require('node:crypto');
const { isIP } = require('node:net');
const { deadline } = require('./campus-jobs');
const codes = new Set(['CSE', 'ECE', 'EEE', 'ICE', 'Mechanical', 'Civil', 'AI-DS', 'EC-VLSI']);

function submission(data, now = Date.now()) {
  const read = (key, max) => {
    const value = typeof data[key] === 'string' ? data[key].trim() : '';
    if (!value || value.length > max || /[\u0000-\u001f]/.test(value))
      throw Error('Please check the ' + key + ' field.');
    return value;
  };
  const company = read('company', 100),
    title = read('title', 140),
    city = read('city', 75),
    contact = read('contact', 190);
  const duration = read('duration', 55),
    eligibility = read('eligibility', 240),
    mode = read('mode', 15),
    pay = read('pay', 15);
  const amount = Number(data.amount);
  if (
    !['On-site', 'Hybrid', 'Remote'].includes(mode) ||
    !['Paid', 'Unpaid'].includes(pay) ||
    (pay === 'Paid' && !(Number.isInteger(amount) && amount > 0 && amount <= 1000000))
  )
    throw Error('Check work mode and monthly stipend.');
  if (
    !Array.isArray(data.departments) ||
    !data.departments.length ||
    !data.departments.every((d) => codes.has(d))
  )
    throw Error('Choose the eligible departments.');
  if (data.years && !/^20\d{2}(?:\s*,\s*20\d{2})*$/.test(String(data.years).trim()))
    throw Error('Enter years as 2027, 2028.');
  const date = read('deadline', 10),
    expires = deadline(date);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(expires > now && expires <= now + 366 * 86400000))
    throw Error('Enter a future deadline within the next year.');
  if (/\b(usa|new york|canada|uk|london|australia|singapore|germany|dubai)\b/i.test(city))
    throw Error('Enter a city in India.');
  if (data.india !== true || !/^[\p{L} .'-]+$/u.test(city))
    throw Error('Only India-based internships are eligible.');
  const dest = new URL(read('url', 800));
  if (
    dest.protocol !== 'https:' ||
    dest.username ||
    dest.password ||
    dest.port ||
    isIP(dest.hostname) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(dest.hostname) ||
    /\.(local|localhost|internal)$/.test(dest.hostname)
  )
    throw Error('Use the official HTTPS application URL.');
  if (!/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(contact)) throw Error('Enter your work email.');
  const id = createHash('sha256')
    .update('Campus/' + dest.href + '/' + title.toLowerCase() + '/' + date)
    .digest('hex');
  return {
    id,
    company,
    title,
    url: dest.href,
    mode,
    pay,
    source: 'Campus',
    board: 'Campus',
    published: new Date(now).toISOString(),
    expires,
    eligibility,
    contact,
    duration,
    location: city + ', India',
    eligibleDepartments: [...new Set(data.departments)],
    departments: [...new Set(data.departments)],
    description: String(data.description || '').slice(0, 2000),
    years: String(data.years || '').match(/\b20\d\d\b/g) || [],
    skills: String(data.skills || '')
      .split(',')
      .map((x) => x.trim().slice(0, 65))
      .filter(Boolean)
      .slice(0, 20),
    schedule: ['Part-time', 'Full-time'].includes(data.schedule) ? data.schedule : '',
    categories: ['Startup', 'Research', 'Government', 'PPO mentioned'].filter((x) => x === data.category),
    stipend: pay === 'Paid' ? '₹' + amount.toLocaleString('en-IN') + ' / month' : '',
  };
}
module.exports = submission;
