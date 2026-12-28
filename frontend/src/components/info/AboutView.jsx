import { Icon } from '../common/Icon';

export function AboutView({ college = 'PSG iTech' }) {
  return (
    <main className="main">
      <div className="page-head">
        <div>
          <h1>About</h1>
          <p>{college} Career Development Centre · Placement archive</p>
        </div>
      </div>
      <div className="panel">
        <div className="info-stack">
          <p className="info-lead">
            {college} Placement Guides is built by the Career Development Centre to turn post-drive senior debriefs
            into structured, company-wise preparation folders for every batch.
          </p>
          <div className="about-grid">
            <div className="about-card">
              <div className="about-ic"><Icon name="folder" /></div>
              <h4>Company Folders</h4>
              <p>
                Organised by company, department, and year so you can locate relevant interview rounds, core topics,
                and past drive PDFs in seconds.
              </p>
            </div>
            <div className="about-card">
              <div className="about-ic"><Icon name="pen" /></div>
              <h4>Interactive Study Reader</h4>
              <p>
                Read PDFs directly in the browser with Pen, Pencil, and Highlighter annotations saved privately to your
                student account.
              </p>
            </div>
            <div className="about-card">
              <div className="about-ic"><Icon name="star" /></div>
              <h4>Quick Find &amp; Favourites</h4>
              <p>
                Star target companies for quick revision, resume recent guides automatically, or jump anywhere using /
                or Ctrl/⌘ + K.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
