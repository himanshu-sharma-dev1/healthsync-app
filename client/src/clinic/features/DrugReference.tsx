import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ExternalLink } from 'lucide-react';
import { Dialog, Problem } from '../ui';
import { stamp, useData } from '../api';

type Example = { code: string; name: string; aliases: string[] };
type Result = {
  code: string;
  name: string;
  conceptUrl: string;
  labelsUrl: string;
  checkedAt: string;
  labelsAvailable: boolean;
  labels: Array<{ setid: string; title: string; url: string; published: string; version: number }>;
};
const path = '/reference/medicines';

function Source({ url, label }: { url: string; label: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="reference-link">
      {label} <ExternalLink size={14} />
    </a>
  );
}
function ResultView({ code }: { code: string }) {
  const { data, isLoading, error } = useData<Result>(path + '/' + code, 0);
  if (error) return <Problem error={error.message} />;
  if (isLoading || !data) return <p role="status">Checking the U.S. source records…</p>;
  return (
    <div className="stack" aria-live="polite">
      <div>
        <h3>{data.name}</h3>
        <Source url={data.conceptUrl} label={'RxNorm · RxCUI ' + data.code} />
        <small>Checked {stamp(data.checkedAt)} IST</small>
      </div>
      <div>
        <b>DailyMed label examples</b>
        {!data.labelsAvailable ? (
          <p>DailyMed is unavailable. No label could be verified.</p>
        ) : !data.labels.length ? (
          <p>DailyMed returned no labels for this product.</p>
        ) : (
          data.labels.map((label) => (
            <div className="reference-row" key={label.setid}>
              <Source url={label.url} label={label.title} />
              <small>
                Version {label.version} · {label.published}
              </small>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function ReferenceDialog({ close }: { close: () => void }) {
  const { data, isLoading, error } = useData<Example[]>(path, 0);
  const [term, type] = useState('');
  const [code, choose] = useState('');
  const [selected, show] = useState('');
  const entries =
    data?.filter((e) =>
      [e.code, e.name, ...e.aliases].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
    ) ?? [];
  return (
    <Dialog title="Medicine reference" close={close}>
      <div className="stack reference">
        <p>
          Look up a U.S. product and its published labels. This small example list is independent of the
          prescription.
        </p>
        {isLoading && <small>Opening references…</small>}
        <Problem error={error?.message} />
        {data && (
          <>
            <label>
              Search reference list
              <input
                type="search"
                value={term}
                placeholder="Name or RxCUI"
                maxLength={96}
                onChange={(e) => {
                  type(e.target.value);
                  choose('');
                  show('');
                }}
              />
            </label>
            {entries.length ? (
              <label>
                Reference product
                <select
                  value={code}
                  onChange={(e) => {
                    choose(e.target.value);
                    show('');
                  }}
                >
                  <option value="">Select the exact form and strength</option>
                  {entries.map((c) => (
                    <option value={c.code} key={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p role="status">No match in this example list. Check the full product separately.</p>
            )}
            {code && <b>{entries.find((e) => e.code === code)?.name}</b>}
            <small>
              Search stays here. Only the selected public RxCUI goes to RxNorm and DailyMed when you check
              sources.
            </small>
            {!selected ? (
              <button type="button" disabled={!code} className="primary" onClick={() => show(code)}>
                Check sources
              </button>
            ) : (
              <ResultView code={selected} />
            )}
          </>
        )}
        <small>
          No dose, interaction or suitability checks. Verify the exact product and local guidance
          independently.
        </small>
        <small>
          Source: U.S. National Library of Medicine (NLM), NIH, HHS. NLM bears no responsibility for
          HealthSync and endorses no product.
        </small>
      </div>
    </Dialog>
  );
}
export function DrugReference() {
  const [visible, show] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => show(true)}>
        <BookOpen /> Medicine reference
      </button>
      {visible && createPortal(<ReferenceDialog close={() => show(false)} />, document.body)}
    </>
  );
}
