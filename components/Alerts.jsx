'use client';
import { AlertOctagon, AlertTriangle, CircleAlert } from 'lucide-react';

const SEVERITY = {
  critical: [AlertOctagon, 'Critical'],
  serious: [CircleAlert, 'Serious'],
  warning: [AlertTriangle, 'Warning'],
};
export default function Alerts({ result, onShow }) {
  const { alerts, notEvaluated } = result;
  return (
    <section className="bi-box alerts" id="alerts" aria-label="Management alerts">
      <div className="bi-head">
        <div>
          <h2>Management alerts</h2>
          <small>
            <b>{alerts.length}</b> to review · thresholds are set in Admin
          </small>
        </div>
      </div>
      {alerts.length ? (
        <ol className="timeline">
          {alerts.map((a) => {
            const [Icon, word] = SEVERITY[a.severity];
            return (
              <li key={a.type} className={a.severity}>
                <span className="tl-icon">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <div>
                  <b>{a.type}</b> <em>{word}</em>
                  <p>
                    {['Stock over 350 days', 'Not launched stock', 'Sales decline'].includes(a.type)
                      ? a.detail
                      : a.count.toLocaleString('en-US') + ' · ' + a.detail}
                  </p>
                  {a.items && (
                    <details>
                      <summary>Show list</summary>
                      {a.items.map((i) => (
                        <button key={i.label} className="alert-item" onClick={() => onShow(a, i)}>
                          <span>{i.label}</span>
                          <b>{i.value}</b>
                        </button>
                      ))}
                    </details>
                  )}
                  {a.limitation && <small>Limitation: {a.limitation}</small>}
                  {(a.status || a.band || a.href) && (
                    <button className="textbutton" onClick={() => onShow(a)}>
                      View details
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="bi-note">No thresholds are exceeded in the checks that could run.</p>
      )}
      {!!notEvaluated.length && (
        <details className="notevaluated">
          <summary>{notEvaluated.length} check(s) could not run</summary>
          <ul>
            {notEvaluated.map((n) => (
              <li key={n.type}>
                <b>{n.type}:</b> {n.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
