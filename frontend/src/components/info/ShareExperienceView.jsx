import { useToast } from '../../context/ToastContext';
import { Icon } from '../common/Icon';

const FEEDBACK_FORMS = [
  {
    batch: '2023 – 2027 Batch',
    title: '2023 - 2027 Batch - Placement Drive Feedback',
    url: 'https://forms.gle/evLEvga2XRVQsvke9',
    description:
      'Final-year and pre-final students from the 2023–2027 graduating batch can submit interview rounds, test patterns, and preparation tips.',
    accent: 'blue',
  },
  {
    batch: '2024 – 2028 Batch',
    title: '2024 - 2028 Batch - Placement Drive Feedback',
    url: 'https://forms.gle/3q5FEaevBcomJ888A',
    description:
      'Students from the 2024–2028 batch can share internship or placement drive experiences, coding questions, and round debriefs.',
    accent: 'orange',
  },
];

export function ShareExperienceView() {
  const { toast } = useToast();

  const copyLink = async (url, label) => {
    try {
      await navigator.clipboard.writeText(url);
      toast(`Copied link for ${label}.`);
    } catch {
      toast('Could not copy link — please open the form directly.', 'err');
    }
  };

  return (
    <main className="main">
      <div className="page-head">
        <div>
          <h1>Share placement experience</h1>
          <p>
            Select your graduating batch below to submit your drive feedback via Google Forms. CDC reviews every
            submission and publishes compiled guides into the company folders.
          </p>
        </div>
      </div>

      <div className="panel">
        <div className="info-stack">
          <div className="share-grid">
            {FEEDBACK_FORMS.map((form) => (
              <article key={form.url} className={`share-card is-${form.accent}`}>
                <div className="share-card-top">
                  <span className="share-batch-pill">{form.batch}</span>
                  <span className="share-form-ic">
                    <Icon name="book" />
                  </span>
                </div>

                <h3>{form.title}</h3>
                <p>{form.description}</p>

                <div className="share-url-box">
                  <span>{form.url}</span>
                </div>

                <div className="share-card-acts">
                  <a
                    className={`btn ${form.accent === 'orange' ? 'accent' : ''}`}
                    href={form.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open feedback form
                    <Icon name="external" />
                  </a>
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() => copyLink(form.url, form.batch)}
                  >
                    <Icon name="copy" />
                    Copy link
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="notice" style={{ margin: '6px 0 0' }}>
            <Icon name="shield" />
            <div>
              <b>Submission guidelines: </b>
              Describe round structure, topics tested, and preparation strategy in your own words. Please avoid sharing
              confidential test screenshots or personal interviewer details.
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
