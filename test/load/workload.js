import http from 'k6/http';
import { check, sleep } from 'k6';
const n = Number(__ENV.LOAD_VUS || 25);
export function setup() {
  return http
    .get('http://127.0.0.1:' + Number(__ENV.FIXTURE_PORT), { headers: { Authorization: __ENV.FIXTURE_KEY } })
    .json();
}
export const options = {
  stages: [
    { duration: '5s', target: Math.ceil(n / 4) },
    { duration: '10s', target: Math.ceil(n / 4) },
    { duration: '2s', target: n },
    { duration: __ENV.HOLD || '15s', target: n },
    { duration: '5s', target: 0 },
  ],
  thresholds: { http_req_failed: ['rate<0.01'] },
};
export default function (fixture) {
  const { base, tokens, admin, jobs, domain } = fixture;
  const index = __VU - 1;
  if (!tokens[index] || !base.startsWith('http://127.0.0.1:')) throw Error('Use isolated accounts only');
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' };
  function hit(path, body, token = tokens[index]) {
    const params = {
      headers,
      cookies: { cdc_session: { value: token, replace: true } },
      tags: { name: path.split('?')[0].replace(/[a-f0-9]{64}/, 'job') },
    };
    const r = body
      ? http.post(base + '/api/' + path, JSON.stringify(body), params)
      : http.get(base + '/api/' + path, params);
    check(r, { 'request successful': (r) => r.status === 200 });
  }
  if (__ITER === 0) {
    if (index % 10 === 0)
      hit('auth/student-login', { email: 'load' + index + '@' + domain, password: __ENV.FIXTURE_KEY });
    hit('auth/me');
    hit('internships/' + jobs[index % jobs.length] + '/apply', {});
    hit('internships/' + jobs[index % jobs.length] + '/status', { stage: 'SHORTLISTED', version: 0 });
  }
  if (index % 10 === 0) hit('admin/internships/analytics', null, admin);
  hit('internships/discover?department=CSE&search=' + (index % 2 ? 'software' : 'coimbatore'));
  hit('internships/mine');
  sleep(1 + Math.random());
}
