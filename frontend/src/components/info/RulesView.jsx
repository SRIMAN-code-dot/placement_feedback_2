import { Icon } from '../common/Icon';

const COMMUNITY_RULES = [
  {
    title: 'Paraphrase, Never Leak',
    body: 'Summarize interview rounds, recurring topics, and key takeaways in your own words. Never upload proprietary test papers, screenshots, or word-for-word confidential prompts.',
    ic: 'shield',
  },
  {
    title: 'Protect Personal Privacy',
    body: 'Keep all feedback anonymous toward individuals. Omit interviewer names, personal phone numbers, email addresses, and any identifying details.',
    ic: 'eyeoff',
  },
  {
    title: 'Keep Contributions Authentic',
    body: 'Submit only firsthand drive experiences and verified preparation notes. Fabricated stories, exaggerated claims, and impersonation are strictly prohibited.',
    ic: 'book',
  },
  {
    title: 'Maintain Mutual Respect',
    body: 'Treat peers, seniors, and recruiters courteously. Harassment, derogatory remarks, and personal attacks have no place here; offer feedback constructively.',
    ic: 'users',
  },
  {
    title: 'Zero Spam or Self-Promotion',
    body: 'Keep guides strictly focused on placement readiness. Exclude promotional links, referral spam, and off-topic posts, and flag policy violations for CDC review.',
    ic: 'rules',
  },
];

export function RulesView() {
  return (
    <main className="main">
      <div className="page-head">
        <div>
          <h1>Community rules</h1>
          <p>Standards for publishing, reviewing, and sharing interview preparation material.</p>
        </div>
      </div>
      <div className="panel">
        <div className="info-stack">
          <p className="info-lead">
            Follow these guidelines so every placement guide remains accurate, respectful, and safe for the entire
            campus community.
          </p>
          <div className="rules-list">
            {COMMUNITY_RULES.map((r, i) => (
              <article key={r.title} className="rule-card">
                <div className="rule-num">{String(i + 1).padStart(2, '0')}</div>
                <div className="rule-ic"><Icon name={r.ic} /></div>
                <div className="rule-copy">
                  <h4>{r.title}</h4>
                  <p>{r.body}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
