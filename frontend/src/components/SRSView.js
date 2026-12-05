// SRS View component
// Older projects only have the basic fields; everything new is optional.

const list = (v) => (Array.isArray(v) ? v : []);

const PRIORITY_LABEL = { must: "Must", should: "Should", could: "Could" };

// Section titles follow the SRS standard chosen when generating.
const TITLES = {
  ieee29148: { intro: "Introduction", users: "Stakeholders and Users", fr: "Functional Requirements",
    nfr: "Performance and Quality Requirements", constraints: "Design Constraints", assumptions: "Assumptions and Dependencies" },
  ieee830: { intro: "Introduction", users: "User Characteristics", fr: "Functional Requirements",
    nfr: "Non-Functional Requirements", constraints: "Constraints", assumptions: "Assumptions and Dependencies" },
  agile: { intro: "Product Vision", users: "Personas", fr: "User Stories",
    nfr: "Quality Attributes", constraints: "Constraints", assumptions: "Assumptions" },
};
const STANDARD_LABEL = { ieee29148: "ISO/IEC/IEEE 29148:2018", ieee830: "IEEE Std 830-1998", agile: "Agile user stories" };

function SRSView({ srs }) {
  if (!srs || typeof srs !== "object") {
    return <div className="srs-view"><p>No SRS available.</p></div>;
  }

  const frs = list(srs.functional_requirements);
  const hasPriority = frs.some((r) => r.priority);
  const assumptions = list(srs.assumptions);
  const trace = list(srs.traceability);
  const warnings = list(srs.consistency_warnings);
  const arch = srs.architecture && typeof srs.architecture === "object" ? srs.architecture : null;
  let n = 0;
  const num = () => ++n;
  const standard = TITLES[srs.standard] ? srs.standard : null;
  const T = TITLES[standard || "ieee830"];
  const agile = standard === "agile";

  return (
    <div className="srs-view">
      <h2>{srs.project_title}</h2>
      {standard && <div className="srs-standard-badge">Standard: {STANDARD_LABEL[standard]}</div>}

      <section>
        <h3>{num()}. {T.intro}</h3>
        <p><strong>Purpose:</strong> {srs.purpose}</p>
        <p><strong>Scope:</strong> {srs.scope}</p>
      </section>

      <section>
        <h3>{num()}. {T.users}</h3>
        <ul>
          {list(srs.user_classes).map((u, i) => (
            <li key={i}>{u}</li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{num()}. {T.fr}</h3>
        <table className="req-table">
          <thead>
            <tr>
              <th>ID</th>
              {hasPriority && <th>Priority</th>}
              <th>Title</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {frs.map((req) => (
              <tr key={req.id}>
                <td>{req.id}</td>
                {hasPriority && <td>{PRIORITY_LABEL[req.priority] || req.priority}</td>}
                <td>{req.title}</td>
                <td>
                  {agile && req.user_story ? <strong className="srs-story">{req.user_story}</strong> : req.description}
                  {list(req.acceptance_criteria).length > 0 && (
                    <ul style={{ marginTop: 6, marginBottom: 0 }}>
                      {req.acceptance_criteria.map((c, i) => (
                        <li key={i} style={{ fontSize: "0.92em", opacity: 0.85 }}>{c}</li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>{num()}. {T.nfr}</h3>
        <table className="req-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Type</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {list(srs.non_functional_requirements).map((req) => (
              <tr key={req.id}>
                <td>{req.id}</td>
                <td>{req.type}</td>
                <td>{req.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>{num()}. {T.constraints}</h3>
        <ul>
          {list(srs.constraints).map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </section>

      {assumptions.length > 0 && (
        <section>
          <h3>{num()}. {T.assumptions}</h3>
          <ul>
            {assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      {arch && (
        <section>
          <h3>{num()}. System Architecture &amp; Scale</h3>
          {list(arch.capacity).length > 0 && (
            <>
              <p style={{ opacity: 0.8, marginBottom: 4 }}><strong>Capacity estimates</strong> (back-of-the-envelope)</p>
              <div className="scale-cards">
                {arch.capacity.map((c, i) => (
                  <div className="scale-card" key={i}>
                    <div className="scale-card-value">{c.value}</div>
                    <div className="scale-card-metric">{c.metric}</div>
                    {c.reasoning && <div className="scale-card-why">{c.reasoning}</div>}
                  </div>
                ))}
              </div>
            </>
          )}
          {list(arch.scaling_decisions).length > 0 && (
            <table className="req-table">
              <thead>
                <tr><th>Bottleneck</th><th>Design decision</th><th>Components</th></tr>
              </thead>
              <tbody>
                {arch.scaling_decisions.map((d, i) => (
                  <tr key={i}>
                    <td>{d.concern}</td>
                    <td>{d.strategy}</td>
                    <td>{list(d.components).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list(arch.components).length > 0 && (
            <table className="req-table">
              <thead>
                <tr><th>Component</th><th>Type</th><th>Technology</th><th>Responsibility</th><th>Scaling</th></tr>
              </thead>
              <tbody>
                {arch.components.map((c, i) => (
                  <tr key={i}>
                    <td>{c.name}</td>
                    <td>{c.kind}</td>
                    <td>{c.technology}</td>
                    <td>{c.responsibility}</td>
                    <td>{c.scaling}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {trace.length > 0 && (
        <section>
          <h3>{num()}. Traceability (Use Case → Requirements)</h3>
          <table className="req-table">
            <thead>
              <tr>
                <th>Use Case</th>
                <th>Actors</th>
                <th>Requirements</th>
              </tr>
            </thead>
            <tbody>
              {trace.map((t, i) => (
                <tr key={i}>
                  <td>{t.use_case}</td>
                  <td>{list(t.actors).join(", ")}</td>
                  <td>{list(t.requirements).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {warnings.length > 0 && (
        <section>
          <h3>{num()}. Design Consistency Checks</h3>
          <p style={{ opacity: 0.8 }}>
            Gaps found automatically. Ask for a fix in the chat, e.g. "cover FR-07 with a use case".
          </p>
          <ul>
            {warnings.map((w, i) => (
              <li key={i}>⚠ {w}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default SRSView;
