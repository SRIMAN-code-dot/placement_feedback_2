import { useState } from 'react';
import { api } from '../api/client';
import { departments } from '../utils/internship-filters';

export function EmployerPage() {
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setMessage('');
    try {
      await api.post('/api/campus-openings', {
        ...Object.fromEntries(data),
        india: data.has('india'),
        departments: data.getAll('departments'),
      });
      form.reset();
      setPaid(true);
      setMessage('Sent to the placement team for review.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="main intern in-submit">
      <a href="/">← PSG iTech placement portal</a>
      <header>
        <div className="in-kicker">Career Development Centre</div>
        <h1>Submit an internship</h1>
        <p>
          Employers and faculty can propose India-based openings. The placement team reviews submissions
          before publication. The contact email is visible only to administrators.
        </p>
      </header>
      <form onSubmit={submit} className="in-controls">
        <label>
          Company
          <input className="input" name="company" required maxLength="100" />
        </label>
        <label>
          Work email
          <input className="input" type="email" name="contact" required maxLength="190" />
        </label>
        <label>
          Role
          <input className="input" name="title" required maxLength="140" />
        </label>
        <label>
          Indian city or office location
          <input className="input" name="city" required maxLength="75" placeholder="Coimbatore" />
        </label>
        <label>
          Work mode
          <select className="input" name="mode">
            <option>On-site</option>
            <option>Hybrid</option>
            <option>Remote</option>
          </select>
        </label>
        <label>
          Duration
          <input className="input" name="duration" placeholder="12 weeks" required maxLength="55" />
        </label>
        <label>
          Compensation
          <select className="input" name="pay" onChange={(e) => setPaid(e.target.value === 'Paid')}>
            <option>Paid</option>
            <option>Unpaid</option>
          </select>
        </label>
        <label>
          Monthly stipend in ₹
          <input
            className="input"
            name="amount"
            disabled={!paid}
            type="number"
            min="1"
            max="1000000"
            required
          />
        </label>
        <fieldset>
          <legend>Eligible departments</legend>
          <div className="in-row">
            {Object.entries(departments).map(([key, label]) => (
              <label key={key} title={label}>
                <input type="checkbox" name="departments" value={key} /> {key}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="in-wide">
          Description
          <textarea className="input" name="description" maxLength={2000} />
        </label>
        <label>
          Skills (comma separated)
          <input className="input" name="skills" />
        </label>
        <label>
          Eligible graduation years
          <input className="input" name="years" placeholder="2027, 2028" />
        </label>
        <label>
          Schedule
          <select name="schedule" className="input">
            <option value="">Unspecified</option>
            <option>Part-time</option>
            <option>Full-time</option>
          </select>
        </label>
        <label>
          Category
          <select name="category" className="input">
            <option value="">Unspecified</option>
            <option>Startup</option>
            <option>Government</option>
            <option>Research</option>
            <option>PPO mentioned</option>
          </select>
        </label>
        <label>
          Eligibility
          <input
            className="input"
            name="eligibility"
            placeholder="Year, degree and prerequisites"
            required
            maxLength="240"
          />
        </label>
        <label>
          Application deadline (IST)
          <input className="input" name="deadline" type="date" required />
        </label>
        <label className="in-wide">
          Official application link
          <input className="input" name="url" type="url" placeholder="https://" required maxLength="800" />
        </label>
        <label className="in-wide">
          <input type="checkbox" required name="india" /> I am authorised to share this fee-free opportunity
          for students in India.
        </label>
        <button className="btn" type="submit" disabled={busy}>
          Send for review
        </button>
        <p role="status">{message}</p>
      </form>
    </main>
  );
}
