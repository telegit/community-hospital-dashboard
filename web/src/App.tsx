import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import logo from "./assets/cu-community-hospital-logo.png";
import { api, ApiError, bloodTypes, statuses } from "./api";
import type {
  Note,
  Patient,
  PatientData,
  PatientPage,
  PatientStats,
  Status,
  Summary,
} from "./api";

function Layout() {
  return (
    <>
      <a className="skip" href="#main-content">
        Skip to content
      </a>
      <header className="top">
        <Link to="/" className="brand">
          <img className="logo-mark" src={logo} alt="CU Community Hospital" />
          <small>Patient Desk</small>
        </Link>
        <nav aria-label="Quick navigation">
          <NavLink to="/patients">Patient directory</NavLink>
        </nav>
        <small className="demo">Synthetic data only</small>
      </header>
      <div className="shell">
        <aside className="sidebar">
          <p className="eyebrow">Workspace</p>
          <nav aria-label="Workspace">
            <NavLink end to="/">
              Overview
            </NavLink>
            <NavLink to="/patients">Patients</NavLink>
          </nav>
        </aside>
        <main id="main-content">
          <Outlet />
        </main>
      </div>
    </>
  );
}

function Heading({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="heading">
      <div>
        <p className="eyebrow">{label}</p>
        <h1>{title}</h1>
      </div>
      {children}
    </header>
  );
}
function ErrorBox({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="error" role="alert">
      {error.message}
      {retry && (
        <button type="button" className="quiet" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  );
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}

function KpiCard({
  label,
  value,
  total,
  tone,
  to,
}: {
  label: string;
  value: number | undefined;
  total?: number;
  tone?: Status;
  to?: string;
}) {
  const percent =
    tone && value !== undefined && total
      ? Math.round((value / total) * 100)
      : undefined;
  const className = `kpi-card${tone ? ` ${tone}` : ""}`;
  const content = (
    <>
      <p className="kpi-value">{value ?? "–"}</p>
      <p className="kpi-label">{label}</p>
      {percent !== undefined && (
        <p className="kpi-percent">{percent}% of total</p>
      )}
    </>
  );
  // Links to the patient list pre-filtered by this card's status; see
  // PatientList's initial filter state below.
  return to ? (
    <Link className={className} to={to} state={{ status: tone }}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function Home() {
  const stats = useQuery({
    queryKey: ["patients", "stats"],
    queryFn: ({ signal }) => api<PatientStats>("/patients/stats", { signal }),
  });
  return (
    <>
      <Heading label="Overview" title="Patient management" />
      {stats.error && (
        <ErrorBox error={stats.error} retry={() => void stats.refetch()} />
      )}
      <section className="kpis" aria-label="Patient summary metrics">
        <KpiCard
          label="Total patients"
          value={stats.data?.total}
          to="/patients"
        />
        <KpiCard
          label="Active"
          value={stats.data?.active}
          total={stats.data?.total}
          tone="active"
          to="/patients"
        />
        <KpiCard
          label="Needs follow-up"
          value={stats.data?.follow_up}
          total={stats.data?.total}
          tone="follow_up"
          to="/patients"
        />
        <KpiCard
          label="Inactive"
          value={stats.data?.inactive}
          total={stats.data?.total}
          tone="inactive"
          to="/patients"
        />
      </section>
      <section className="hero">
        <p className="eyebrow">Clinical workspace demo</p>
        <h2>One place to find your patients and review their notes.</h2>
        <p>
          Search patient records, update details, and view a summary of
          documented clinical information.
        </p>
        <Link className="button" to="/patients">
          Open patient directory <span aria-hidden="true">→</span>
        </Link>
      </section>
    </>
  );
}

function initialStatusFrom(state: unknown): string {
  // Set by the "Needs follow-up" KPI card link so arriving from it opens
  // the list pre-filtered, without making status part of the URL.
  const value = (state as { status?: unknown } | null)?.status;
  return typeof value === "string" && value in statuses ? value : "";
}

function PatientList() {
  const location = useLocation();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState({
    q: "",
    status: initialStatusFrom(location.state),
    order: "name:asc",
    page: 1,
  });
  useEffect(() => {
    const id = window.setTimeout(() => {
      setFilter((f) =>
        f.q === search.trim() ? f : { ...f, q: search.trim(), page: 1 },
      );
    }, 250);
    return () => window.clearTimeout(id);
  }, [search]);
  const [sort, direction] = filter.order.split(":");
  const query = new URLSearchParams({
    q: filter.q,
    page: String(filter.page),
    sort,
    direction,
  });
  if (filter.status) query.set("status", filter.status);
  const result = useQuery({
    queryKey: ["patients", filter],
    queryFn: ({ signal }) => api<PatientPage>("/patients?" + query, { signal }),
    placeholderData: keepPreviousData,
  });
  const data = result.data;
  const pages = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / (data?.page_size ?? 10)),
  );
  useEffect(() => {
    if (data && !result.isPlaceholderData)
      setFilter((f) => (f.page > pages ? { ...f, page: pages } : f));
  }, [data, pages, result.isPlaceholderData]);

  return (
    <>
      <Heading label="Patient directory" title="Patients">
        <Link className="button" to="/patients/new">
          + New patient
        </Link>
      </Heading>
      <section className="panel" aria-label="Patient list">
        <div className="filters">
          <label>
            Search by name
            <input
              type="search"
              value={search}
              maxLength={100}
              placeholder="e.g. Morgan Alder"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            Status
            <select
              value={filter.status}
              onChange={(e) =>
                setFilter((f) => ({ ...f, status: e.target.value, page: 1 }))
              }
            >
              <option value="">All statuses</option>
              {Object.entries(statuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort by
            <select
              value={filter.order}
              onChange={(e) =>
                setFilter((f) => ({ ...f, order: e.target.value, page: 1 }))
              }
            >
              <option value="name:asc">Last name A–Z</option>
              <option value="name:desc">Last name Z–A</option>
              <option value="age:asc">Youngest first</option>
              <option value="age:desc">Oldest first</option>
              <option value="last_visit:desc">Most recent visit</option>
              <option value="status:asc">Status</option>
            </select>
          </label>
        </div>
        {result.error && (
          <ErrorBox error={result.error} retry={() => void result.refetch()} />
        )}
        {result.isPending && <p role="status">Loading patients…</p>}
        {data && (
          <>
            <p className="muted" role="status">
              {result.isPlaceholderData
                ? "Updating results…"
                : `${data.total} patient${data.total === 1 ? "" : "s"} found`}
            </p>
            {data.items.length === 0 ? (
              <p>No matching patients.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Patient</th>
                      <th scope="col">Age</th>
                      <th scope="col">Last visit</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((p) => (
                      <tr key={p.id}>
                        <th scope="row">
                          <Link to={`/patients/${p.id}`}>
                            {p.first_name} {p.last_name}
                          </Link>
                        </th>
                        <td>{p.age}</td>
                        <td>
                          {p.last_visit
                            ? formatDate(p.last_visit)
                            : "Not recorded"}
                        </td>
                        <td>
                          <span className={`pill ${p.status}`}>
                            {statuses[p.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <nav className="pagination" aria-label="Pagination">
              <button
                className="quiet"
                disabled={filter.page <= 1 || result.isPlaceholderData}
                onClick={() => setFilter((f) => ({ ...f, page: f.page - 1 }))}
              >
                Previous
              </button>
              <span>
                Page {data.page} of {pages}
              </span>
              <button
                className="quiet"
                disabled={filter.page >= pages || result.isPlaceholderData}
                onClick={() => setFilter((f) => ({ ...f, page: f.page + 1 }))}
              >
                Next
              </button>
            </nav>
          </>
        )}
      </section>
    </>
  );
}

function PatientDetail({ id }: { id: number }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const patient = useQuery({
    queryKey: ["patient", id],
    queryFn: ({ signal }) => api<Patient>(`/patients/${id}`, { signal }),
  });
  const remove = useMutation({
    mutationFn: () => api<void>(`/patients/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["patients"] });
      navigate("/patients", { replace: true });
      qc.removeQueries({ queryKey: ["patient", id] });
    },
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (patient.error)
    return (
      <>
        <Heading label="Patient chart" title="Patient unavailable" />
        <ErrorBox error={patient.error} retry={() => void patient.refetch()} />
        <Link to="/patients">Back to patients</Link>
      </>
    );
  if (!patient.data) return <p role="status">Loading patient…</p>;
  const p = patient.data;
  return (
    <>
      <Link className="back" to="/patients">
        ← Patient directory
      </Link>
      <Heading label="Patient chart" title={`${p.first_name} ${p.last_name}`}>
        <Link className="button" to={`/patients/${id}/edit`}>
          Edit patient
        </Link>
      </Heading>
      <section className="panel">
        <div className="section-head">
          <h2>Profile</h2>
          <span className={`pill ${p.status}`}>{statuses[p.status]}</span>
        </div>
        <dl className="facts">
          {[
            ["Age", p.age],
            ["Date of birth", formatDate(p.dob)],
            ["Last visit", p.last_visit ? formatDate(p.last_visit) : null],
            ["Blood type", p.blood_type],
            ["Conditions", p.conditions],
            ["Allergies", p.allergies],
            ["Email", p.email],
            ["Phone", p.phone],
            ["Address", p.address],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v ?? "Not recorded"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Clinical id={id} />
      <section className="panel delete-box" aria-label="Delete patient">
        {!confirmDelete ? (
          <button
            className="danger-link"
            onClick={() => setConfirmDelete(true)}
          >
            Delete patient
          </button>
        ) : (
          <>
            <p>
              This will permanently delete this demo patient and their notes.
            </p>
            <button
              className="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Confirm deletion
            </button>{" "}
            <button
              className="quiet"
              disabled={remove.isPending}
              onClick={() => {
                setConfirmDelete(false);
                remove.reset();
              }}
            >
              Cancel
            </button>
          </>
        )}
        {remove.error && <ErrorBox error={remove.error} />}
      </section>
    </>
  );
}

function Clinical({ id }: { id: number }) {
  const qc = useQueryClient();
  const [content, setContent] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const notesKey = ["patient", id, "notes"];
  const summaryKey = ["patient", id, "summary"];
  const notes = useQuery({
    queryKey: notesKey,
    queryFn: ({ signal }) => api<Note[]>(`/patients/${id}/notes`, { signal }),
  });
  const summary = useQuery({
    queryKey: summaryKey,
    enabled: showSummary,
    queryFn: ({ signal }) =>
      api<Summary>(`/patients/${id}/summary`, { signal }),
  });
  function refresh() {
    void qc.invalidateQueries({ queryKey: notesKey });
    void qc.invalidateQueries({ queryKey: summaryKey });
  }
  const add = useMutation({
    mutationFn: (text: string) =>
      api<Note>(`/patients/${id}/notes`, {
        method: "POST",
        body: JSON.stringify({
          recorded_at: new Date().toISOString(),
          content: text,
        }),
      }),
    onSuccess: () => {
      setContent("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (noteId: number) =>
      api<void>(`/patients/${id}/notes/${noteId}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteId(null);
      refresh();
    },
  });
  return (
    <>
      <section className="panel">
        <div className="section-head">
          <h2>Clinical notes</h2>
        </div>
        {notes.isPending && <p role="status">Loading notes…</p>}
        {notes.error && (
          <ErrorBox error={notes.error} retry={() => void notes.refetch()} />
        )}
        {notes.data?.length === 0 && <p>No notes on file.</p>}
        {notes.data?.map((n) => (
          <article className="note" key={n.id}>
            <time dateTime={n.recorded_at}>
              {new Date(n.recorded_at).toLocaleString()}
            </time>
            <p>{n.content}</p>
            {deleteId === n.id ? (
              <div>
                <button
                  className="danger"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(n.id)}
                >
                  Confirm note deletion
                </button>{" "}
                <button
                  className="quiet"
                  disabled={remove.isPending}
                  onClick={() => {
                    setDeleteId(null);
                    remove.reset();
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                className="danger-link"
                disabled={remove.isPending}
                onClick={() => {
                  remove.reset();
                  setDeleteId(n.id);
                }}
              >
                Delete note
              </button>
            )}
            {deleteId === n.id && remove.error && (
              <ErrorBox error={remove.error} />
            )}
          </article>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (content.trim()) add.mutate(content.trim());
          }}
        >
          <label>
            Add a clinical note
            <textarea
              rows={3}
              maxLength={4000}
              required
              value={content}
              disabled={add.isPending}
              onChange={(e) => setContent(e.target.value)}
            />
          </label>
          {add.error && <ErrorBox error={add.error} />}
          <button
            className="button"
            disabled={add.isPending || !content.trim()}
          >
            {add.isPending ? "Saving…" : "Add note"}
          </button>
          {add.isSuccess && (
            <span className="muted saved" role="status">
              Note added.
            </span>
          )}
        </form>
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>Patient summary</h2>
          <button
            className="quiet"
            aria-expanded={showSummary}
            aria-controls="summary-content"
            onClick={() => setShowSummary((v) => !v)}
          >
            {showSummary ? "Hide summary" : "View summary"}
          </button>
        </div>
        <div id="summary-content" hidden={!showSummary}>
          {showSummary && (
            <>
              {summary.isPending && <p role="status">Loading summary…</p>}
              {summary.error && (
                <ErrorBox
                  error={summary.error}
                  retry={() => void summary.refetch()}
                />
              )}
              {summary.data && (
                <>
                  <p className="prose">{summary.data.summary}</p>
                  <small className="muted">
                    Generated from chart fields and the latest{" "}
                    {summary.data.excerpts_included} of{" "}
                    {summary.data.note_count} notes. Review source notes before
                    relying on this summary.
                  </small>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}

const empty: PatientData = {
  first_name: "",
  last_name: "",
  dob: "",
  email: null,
  phone: null,
  address: null,
  last_visit: null,
  status: "active",
  blood_type: null,
  allergies: null,
  conditions: null,
};

function PatientEditor({ id }: { id?: number }) {
  const query = useQuery({
    queryKey: ["patient", id],
    enabled: id !== undefined,
    queryFn: ({ signal }) => api<Patient>(`/patients/${id}`, { signal }),
  });
  if (id !== undefined && query.error)
    return (
      <>
        <Heading label="Patient chart" title="Unable to edit patient" />
        <ErrorBox error={query.error} retry={() => void query.refetch()} />
      </>
    );
  if (id !== undefined && !query.data)
    return <p role="status">Loading patient…</p>;
  return (
    <PatientForm key={id ?? "new"} initial={query.data ?? empty} id={id} />
  );
}

function PatientForm({ initial, id }: { initial: PatientData; id?: number }) {
  const [values, setValues] = useState<PatientData>(
    () =>
      Object.fromEntries(
        Object.keys(empty).map((k) => [k, initial[k as keyof PatientData]]),
      ) as PatientData,
  );
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (body: PatientData) =>
      api<Patient>(id === undefined ? "/patients" : `/patients/${id}`, {
        method: id === undefined ? "POST" : "PUT",
        body: JSON.stringify(body),
      }),
    onSuccess: (p) => {
      qc.setQueryData(["patient", p.id], p);
      void qc.invalidateQueries({ queryKey: ["patients"] });
      void qc.invalidateQueries({ queryKey: ["patient", p.id, "summary"] });
      navigate(`/patients/${p.id}`);
    },
  });
  const errors = {
    ...(save.error instanceof ApiError ? save.error.fields : {}),
    ...clientErrors,
  };
  function setField(name: keyof PatientData, value: string | null) {
    setValues((v) => ({ ...v, [name]: value }));
    if (clientErrors[name])
      setClientErrors((e) =>
        Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)),
      );
    if (save.error) save.reset();
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      ...values,
      first_name: values.first_name.trim(),
      last_name: values.last_name.trim(),
    };
    const issues: Record<string, string> = {};
    if (!payload.first_name) issues.first_name = "Enter a first name.";
    if (!payload.last_name) issues.last_name = "Enter a last name.";
    if (!payload.dob) issues.dob = "Enter a date of birth.";
    const today = new Date().toISOString().slice(0, 10);
    if (payload.dob > today)
      issues.dob = "Date of birth cannot be in the future.";
    if (
      payload.last_visit &&
      (payload.last_visit > today || payload.last_visit < payload.dob)
    )
      issues.last_visit = "Enter a visit date between birth and today.";
    if (
      payload.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())
    )
      issues.email = "Enter a valid email address.";
    (["email", "phone", "address", "conditions", "allergies"] as const).forEach(
      (k) => {
        payload[k] = payload[k]?.trim() || null;
      },
    );
    setClientErrors(issues);
    if (!Object.keys(issues).length) save.mutate(payload);
  }
  function field(
    name: keyof PatientData,
    label: string,
    type = "text",
    maxLength?: number,
    required = false,
  ) {
    return (
      <label>
        {label}
        <input
          id={name}
          type={type}
          maxLength={maxLength}
          required={required}
          value={values[name] ?? ""}
          aria-invalid={!!errors[name]}
          aria-describedby={errors[name] ? `${name}-error` : undefined}
          onChange={(e) =>
            setField(name, e.target.value || (required ? "" : null))
          }
        />
        {errors[name] && (
          <span className="field-error" id={`${name}-error`}>
            {errors[name]}
          </span>
        )}
      </label>
    );
  }
  return (
    <>
      <Link
        className="back"
        to={id === undefined ? "/patients" : `/patients/${id}`}
      >
        ← Cancel and go back
      </Link>
      <Heading
        label="Patient chart"
        title={id === undefined ? "New patient" : "Edit patient"}
      />
      <form className="panel" onSubmit={submit} noValidate>
        <fieldset disabled={save.isPending}>
          <legend>Personal information</legend>
          <div className="form-grid">
            {field("first_name", "First name *", "text", 80, true)}
            {field("last_name", "Last name *", "text", 80, true)}
            {field("dob", "Date of birth *", "date", undefined, true)}
            {field("email", "Email", "email", 254)}
            {field("phone", "Phone", "tel", 40)}
            {field("address", "Address", "text", 250)}
          </div>
        </fieldset>
        <fieldset disabled={save.isPending}>
          <legend>Clinical information</legend>
          <div className="form-grid">
            {field("last_visit", "Last visit", "date")}
            <label>
              Status
              <select
                value={values.status}
                onChange={(e) => setField("status", e.target.value as Status)}
              >
                {Object.entries(statuses).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Blood type
              <select
                value={values.blood_type ?? ""}
                onChange={(e) => setField("blood_type", e.target.value || null)}
              >
                <option value="">Not recorded</option>
                {bloodTypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {field("allergies", "Allergies", "text", 500)}
            {field("conditions", "Conditions", "text", 500)}
          </div>
        </fieldset>
        {Object.keys(clientErrors).length > 0 && (
          <div className="error" role="alert">
            Check the highlighted fields before saving.
          </div>
        )}
        {save.error && <ErrorBox error={save.error} />}
        <button className="button" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save patient"}
        </button>
      </form>
    </>
  );
}

function ChartRoute({ edit = false }: { edit?: boolean }) {
  const { id } = useParams();
  const n = Number(id);
  if (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(n) || n < 1)
    return <Navigate to="/not-found" replace />;
  return edit ? <PatientEditor id={n} /> : <PatientDetail key={n} id={n} />;
}

function NotFound() {
  return (
    <>
      <Heading label="404" title="Page not found" />
      <p>Check the address or return to the patient directory.</p>
      <Link className="button" to="/patients">
        Go to patients
      </Link>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="patients" element={<PatientList />} />
        <Route path="patients/new" element={<PatientEditor />} />
        <Route path="patients/:id" element={<ChartRoute />} />
        <Route path="patients/:id/edit" element={<ChartRoute edit />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
