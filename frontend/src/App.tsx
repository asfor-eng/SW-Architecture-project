import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Animal,
  ApiError,
  Coordinates,
  FieldDefinition,
  FieldType,
  LostFoundReport,
  MedicalRecordsResponse,
  SearchResult,
  Species,
  User,
  UserRole,
  apiRequest,
  asErrorMessage,
  thumbnailUrl,
} from "./api";
import { PortalMap } from "./components/PortalMap";

type Tab = "directory" | "shelter" | "medical" | "rescue";

const DEMO_USERS: Record<UserRole, string> = {
  PUBLIC: "public@example.test",
  SHELTER: "shelter@example.test",
  MEDICAL: "medical@example.test",
  ADMIN: "admin@example.test",
};
const DEMO_PASSWORD = "DemoPassword123!";
const DEMO_SHELTER_ID = "20000000-0000-4000-8000-000000000001";

function readStoredUser(): User | null {
  try {
    const stored = localStorage.getItem("pet-portal-user");
    return stored ? (JSON.parse(stored) as User) : null;
  } catch {
    return null;
  }
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    return `${error.code}: ${error.message}`;
  }
  return asErrorMessage(error);
}

function newUuid(): string {
  return crypto.randomUUID();
}

function optionsOf(field: FieldDefinition): string[] {
  return Array.isArray(field.options)
    ? field.options.filter(
        (option): option is string => typeof option === "string",
      )
    : [];
}

function fieldValueForQuery(field: FieldDefinition, value: string): string {
  if (field.type === "number") return value;
  if (field.type === "bool") return value;
  return JSON.stringify(value);
}

function App(): JSX.Element {
  const [user, setUser] = useState<User | null>(readStoredUser);
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem("pet-portal-token"),
  );
  const [tab, setTab] = useState<Tab>("directory");
  const [authOpen, setAuthOpen] = useState(false);
  const [species, setSpecies] = useState<Species[]>([]);
  const [speciesError, setSpeciesError] = useState("");
  const [selectedAnimal, setSelectedAnimal] = useState<Animal | null>(null);

  useEffect(() => {
    if (token) localStorage.setItem("pet-portal-token", token);
    else localStorage.removeItem("pet-portal-token");
    if (user) localStorage.setItem("pet-portal-user", JSON.stringify(user));
    else localStorage.removeItem("pet-portal-user");
  }, [token, user]);

  const loadSpecies = useCallback(async () => {
    try {
      const rows = await apiRequest<Species[]>("/core/species");
      setSpecies(rows);
      setSpeciesError("");
    } catch (error) {
      setSpeciesError(errorText(error));
    }
  }, []);

  useEffect(() => {
    void loadSpecies();
  }, [loadSpecies]);

  const onAuthenticated = (nextUser: User, nextToken: string): void => {
    setUser(nextUser);
    setToken(nextToken);
    setAuthOpen(false);
  };

  const signOut = (): void => {
    setUser(null);
    setToken(null);
    setSelectedAnimal(null);
    setTab("directory");
  };

  const tabs = useMemo<{ id: Tab; label: string }[]>(() => {
    const visible: { id: Tab; label: string }[] = [
      { id: "directory", label: "Adoption Directory" },
    ];
    if (user?.role === "SHELTER" || user?.role === "ADMIN") {
      visible.push({ id: "shelter", label: "Shelter Workspace" });
    }
    if (user?.role === "MEDICAL") {
      visible.push({ id: "medical", label: "Medical Records" });
    }
    visible.push({ id: "rescue", label: "Rescue & Map" });
    return visible;
  }, [user?.role]);

  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) {
      setTab("directory");
    }
  }, [tab, tabs]);

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Pet Portal home">
          <span className="brand-mark">P</span>
          <span>
            <strong>Pet Portal</strong>
            <small>Adoption · Shelter · Rescue</small>
          </span>
        </a>
        <div className="account-area">
          {user ? (
            <>
              <span className={`role-pill role-${user.role.toLowerCase()}`}>
                {user.role}
              </span>
              <span className="account-email">{user.email}</span>
              <button className="button button-quiet" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <button
              className="button button-primary"
              onClick={() => setAuthOpen(true)}
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <nav className="tab-bar" aria-label="Portal sections">
        {tabs.map((item) => (
          <button
            className={`tab-button ${tab === item.id ? "active" : ""}`}
            key={item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {speciesError && <div className="page-alert">{speciesError}</div>}
      <main className="page-content">
        {tab === "directory" && (
          <Directory
            species={species}
            user={user}
            onSelectAnimal={setSelectedAnimal}
            onRequireSignIn={() => setAuthOpen(true)}
          />
        )}
        {tab === "shelter" &&
          (user?.role === "SHELTER" || user?.role === "ADMIN") && (
            <ShelterWorkspace species={species} user={user} />
          )}
        {tab === "medical" && user?.role === "MEDICAL" && (
          <MedicalWorkspace
            initialAnimalId={selectedAnimal?.id ?? ""}
            role={user.role}
          />
        )}
        {tab === "rescue" && <RescueWorkspace species={species} />}
      </main>
      <footer className="site-footer">
        <span>Milestone 3 architectural prototype</span>
        <span>Public API via the gateway</span>
      </footer>

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onAuthenticated={onAuthenticated}
        />
      )}
    </div>
  );
}

function StatusMessage({
  children,
  kind = "info",
}: {
  children: React.ReactNode;
  kind?: "info" | "success" | "error";
}): JSX.Element {
  return <div className={`status-message status-${kind}`}>{children}</div>;
}

function AuthModal({
  onClose,
  onAuthenticated,
}: {
  onClose: () => void;
  onAuthenticated: (user: User, token: string) => void;
}): JSX.Element {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(DEMO_USERS.PUBLIC);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest<{ user: User; token: string }>(
        `/core/auth/${mode === "login" ? "login" : "register"}`,
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        },
      );
      onAuthenticated(response.user, response.token);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const quickFill = (role: UserRole): void => {
    setMode("login");
    setEmail(DEMO_USERS[role]);
    setPassword(DEMO_PASSWORD);
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal-card"
        aria-labelledby="auth-title"
        role="dialog"
        aria-modal="true"
      >
        <button
          className="modal-close"
          aria-label="Close sign-in"
          onClick={onClose}
        >
          ×
        </button>
        <p className="eyebrow">WELCOME TO PET PORTAL</p>
        <h2 id="auth-title">
          {mode === "login" ? "Sign in" : "Create an account"}
        </h2>
        <div className="mode-toggle">
          <button
            className={mode === "login" ? "selected" : ""}
            onClick={() => setMode("login")}
          >
            Login
          </button>
          <button
            className={mode === "register" ? "selected" : ""}
            onClick={() => setMode("register")}
          >
            Register
          </button>
        </div>
        <form className="stack-form" onSubmit={(event) => void submit(event)}>
          <label>
            Email
            <input
              autoComplete="email"
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            Password
            <input
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={8}
              required
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {error && <StatusMessage kind="error">{error}</StatusMessage>}
          <button
            className="button button-primary button-wide"
            disabled={busy}
            type="submit"
          >
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
        <div className="demo-box">
          <strong>Demo accounts</strong>
          <span>
            Shared password: <code>{DEMO_PASSWORD}</code>
          </span>
          <div className="demo-buttons">
            {(["PUBLIC", "SHELTER", "MEDICAL", "ADMIN"] as UserRole[]).map(
              (role) => (
                <button key={role} onClick={() => quickFill(role)}>
                  {role}
                </button>
              ),
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Directory({
  species,
  user,
  onSelectAnimal,
  onRequireSignIn,
}: {
  species: Species[];
  user: User | null;
  onSelectAnimal: (animal: Animal) => void;
  onRequireSignIn: () => void;
}): JSX.Element {
  const [speciesId, setSpeciesId] = useState("");
  const [schema, setSchema] = useState<FieldDefinition[]>([]);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [clearance, setClearance] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SearchResult>({
    animals: [],
    page: 1,
    pageSize: 20,
    total: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [applyAnimal, setApplyAnimal] = useState<Animal | null>(null);
  const [applicationText, setApplicationText] = useState("");
  const [applicationMessage, setApplicationMessage] = useState("");

  useEffect(() => {
    if (!speciesId) {
      setSchema([]);
      return;
    }
    let active = true;
    void apiRequest<FieldDefinition[]>(`/core/species/${speciesId}/schema`)
      .then((definitions) => {
        if (active) setSchema(definitions.filter((field) => field.active));
      })
      .catch((caught: unknown) => {
        if (active) setError(errorText(caught));
      });
    return () => {
      active = false;
    };
  }, [speciesId]);

  const runSearch = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: String(page) });
      if (speciesId) query.set("species", speciesId);
      if (clearance) query.set("is_cleared", clearance);
      for (const field of schema) {
        const value = filters[field.key];
        if (field.filterable && value !== undefined && value !== "") {
          query.set(`attr.${field.key}`, fieldValueForQuery(field, value));
        }
      }
      setResult(
        await apiRequest<SearchResult>(`/core/animals?${query.toString()}`),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setLoading(false);
    }
  }, [clearance, filters, page, schema, speciesId]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const submitApplication = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!applyAnimal) return;
    setApplicationMessage("");
    try {
      await apiRequest("/core/applications", {
        method: "POST",
        body: JSON.stringify({
          animalId: applyAnimal.id,
          answers: { message: applicationText },
        }),
      });
      setApplicationMessage(
        "Application submitted. The shelter will review it soon.",
      );
      setApplicationText("");
      setApplyAnimal(null);
    } catch (caught) {
      setApplicationMessage(errorText(caught));
    }
  };

  const pageCount = Math.max(1, Math.ceil(result.total / 20));

  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">FIND A COMPANION</p>
          <h1>Adoption directory</h1>
          <p className="muted">
            Discover available animals and filter by their live species profile.
          </p>
        </div>
        <span className="count-chip">{result.total} available</span>
      </div>
      <div className="filter-panel">
        <label>
          Species
          <select
            value={speciesId}
            onChange={(event) => {
              setSpeciesId(event.target.value);
              setFilters({});
              setPage(1);
            }}
          >
            <option value="">All species</option>
            {species.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Medical clearance
          <select
            value={clearance}
            onChange={(event) => {
              setClearance(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Any status</option>
            <option value="true">Cleared</option>
            <option value="false">Not yet cleared</option>
          </select>
        </label>
        {schema
          .filter((field) => field.filterable)
          .map((field) => (
            <label key={field.id}>
              {field.label}
              <FieldInput
                field={field}
                value={filters[field.key] ?? ""}
                onChange={(value) =>
                  setFilters((current) => ({ ...current, [field.key]: value }))
                }
              />
            </label>
          ))}
        <button
          className="button button-primary filter-submit"
          onClick={() => {
            setPage(1);
            void runSearch();
          }}
        >
          Search
        </button>
      </div>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {applicationMessage && (
        <StatusMessage
          kind={applicationMessage.includes("submitted") ? "success" : "error"}
        >
          {applicationMessage}
        </StatusMessage>
      )}
      {loading ? (
        <div className="loading-state">
          <span className="spinner" /> Loading animals…
        </div>
      ) : result.animals.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">♡</span>
          <h2>No matches yet</h2>
          <p>Try a different species or filter.</p>
        </div>
      ) : (
        <div className="animal-grid">
          {result.animals.map((animal) => {
            const imageUrl = thumbnailUrl(animal);
            return (
              <article className="animal-card" key={animal.id}>
                <button
                  className="animal-image"
                  onClick={() => onSelectAnimal(animal)}
                  aria-label={`Select ${animal.name}`}
                >
                  {imageUrl ? (
                    <img src={imageUrl} alt={animal.name} loading="lazy" />
                  ) : (
                    <span className="image-placeholder" aria-hidden="true">
                      🐾
                    </span>
                  )}
                  <span className="species-tag">
                    {animal.species_name ??
                      species.find((item) => item.id === animal.species_id)
                        ?.name ??
                      "Pet"}
                  </span>
                </button>
                <div className="animal-card-content">
                  <div className="animal-title-row">
                    <h2>{animal.name}</h2>
                    <span
                      className={`clearance-badge ${animal.is_cleared ? "cleared" : "pending-clearance"}`}
                    >
                      {animal.is_cleared ? "Cleared" : "Clearance pending"}
                    </span>
                  </div>
                  <dl className="attribute-list">
                    {Object.entries(animal.attributes ?? {})
                      .slice(0, 3)
                      .map(([key, value]) => (
                        <div key={key}>
                          <dt>{key.replaceAll("_", " ")}</dt>
                          <dd>{String(value)}</dd>
                        </div>
                      ))}
                  </dl>
                  {user?.role === "PUBLIC" ? (
                    <button
                      className="button button-primary button-wide"
                      onClick={() => {
                        setApplyAnimal(animal);
                        onSelectAnimal(animal);
                      }}
                    >
                      Apply to adopt
                    </button>
                  ) : (
                    <button
                      className="button button-outline button-wide"
                      onClick={() =>
                        user ? onSelectAnimal(animal) : onRequireSignIn()
                      }
                    >
                      {user ? "View pet details" : "Sign in to apply"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="pagination">
        <button
          className="button button-outline"
          disabled={page <= 1}
          onClick={() => setPage((value) => Math.max(1, value - 1))}
        >
          Previous
        </button>
        <span>
          Page {page} of {pageCount}
        </span>
        <button
          className="button button-outline"
          disabled={page >= pageCount}
          onClick={() => setPage((value) => value + 1)}
        >
          Next
        </button>
      </div>
      {applyAnimal && (
        <div className="modal-backdrop">
          <section className="modal-card">
            <button
              className="modal-close"
              aria-label="Close application"
              onClick={() => setApplyAnimal(null)}
            >
              ×
            </button>
            <p className="eyebrow">ADOPTION APPLICATION</p>
            <h2>Tell us about your home for {applyAnimal.name}</h2>
            <form
              className="stack-form"
              onSubmit={(event) => void submitApplication(event)}
            >
              <label>
                A note for the shelter
                <textarea
                  required
                  rows={4}
                  value={applicationText}
                  onChange={(event) => setApplicationText(event.target.value)}
                  placeholder="Share why you would be a good match…"
                />
              </label>
              <button
                className="button button-primary button-wide"
                type="submit"
              >
                Submit application
              </button>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FieldDefinition;
  value: string;
  onChange: (value: string) => void;
}): JSX.Element {
  if (field.type === "bool") {
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Any</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  if (field.type === "enum") {
    return (
      <select
        required={field.required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select…</option>
        {optionsOf(field).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      required={field.required}
      type={
        field.type === "number"
          ? "number"
          : field.type === "date"
            ? "date"
            : "text"
      }
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function ProfileFieldInput({
  field,
  value,
  onChange,
}: {
  field: FieldDefinition;
  value: string | boolean;
  onChange: (value: string | boolean) => void;
}): JSX.Element {
  if (field.type === "bool") {
    return (
      <input
        checked={value === true}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
    );
  }
  if (field.type === "enum") {
    return (
      <select
        required={field.required}
        value={typeof value === "string" ? value : ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select…</option>
        {optionsOf(field).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      required={field.required}
      type={
        field.type === "number"
          ? "number"
          : field.type === "date"
            ? "date"
            : "text"
      }
      value={typeof value === "string" ? value : ""}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function ShelterWorkspace({
  species,
  user,
}: {
  species: Species[];
  user: User | null;
}): JSX.Element {
  const [speciesId, setSpeciesId] = useState(species[0]?.id ?? "");
  const [schema, setSchema] = useState<FieldDefinition[]>([]);
  const [name, setName] = useState("");
  const [attributes, setAttributes] = useState<
    Record<string, string | boolean>
  >({});
  const [fieldKey, setFieldKey] = useState("");
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldType, setFieldType] = useState<FieldType>("text");
  const [fieldOptions, setFieldOptions] = useState("");
  const [fieldRequired, setFieldRequired] = useState(false);
  const [fieldFilterable, setFieldFilterable] = useState(false);
  const [applicationId, setApplicationId] = useState("");
  const [sosId, setSosId] = useState("");
  const [photoAnimalId, setPhotoAnimalId] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSchema = useCallback(async (): Promise<void> => {
    if (!speciesId) return;
    try {
      const result = await apiRequest<FieldDefinition[]>(
        `/core/species/${speciesId}/schema`,
      );
      setSchema(result.filter((field) => field.active));
    } catch (caught) {
      setError(errorText(caught));
    }
  }, [speciesId]);

  useEffect(() => {
    if (!speciesId && species.length > 0) setSpeciesId(species[0].id);
  }, [species, speciesId]);

  useEffect(() => {
    setAttributes({});
    void loadSchema();
  }, [loadSchema]);

  const addField = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!speciesId) return;
    setBusy(true);
    setError("");
    setMessage("");
    const options =
      fieldType === "enum"
        ? fieldOptions
            .split(",")
            .map((option) => option.trim())
            .filter(Boolean)
        : undefined;
    try {
      const created = await apiRequest<FieldDefinition>(
        `/core/species/${speciesId}/fields`,
        {
          method: "POST",
          body: JSON.stringify({
            key: fieldKey,
            label: fieldLabel,
            type: fieldType,
            required: fieldRequired,
            filterable: fieldFilterable,
            ...(options ? { options } : {}),
          }),
        },
      );
      setSchema((current) => [
        ...current.filter((field) => field.key !== created.key),
        created,
      ]);
      setAttributes((current) => ({
        ...current,
        [created.key]: created.type === "bool" ? false : "",
      }));
      setFieldKey("");
      setFieldLabel("");
      setFieldOptions("");
      setFieldRequired(false);
      setFieldFilterable(false);
      setMessage(
        `“${created.label}” is live and available in the profile form.`,
      );
      await loadSchema();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const createAnimal = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const serializedAttributes: Record<string, unknown> = {};
    for (const field of schema) {
      const value = attributes[field.key];
      if (value === undefined || value === "") continue;
      serializedAttributes[field.key] =
        field.type === "number" ? Number(value) : value;
    }
    try {
      const animal = await apiRequest<Animal>("/core/animals", {
        method: "POST",
        body: JSON.stringify({
          shelterId: DEMO_SHELTER_ID,
          speciesId,
          name,
          attributes: serializedAttributes,
        }),
      });
      setMessage(`Profile created for ${animal.name} (${animal.id}).`);
      setName("");
      setAttributes({});
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const updateApplication = async (
    status: "APPROVED" | "REJECTED",
  ): Promise<void> => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/core/applications/${applicationId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessage(`Application ${status.toLowerCase()}.`);
      setApplicationId("");
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const acceptSos = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/rescue/sos/${sosId}/accept`, {
        method: "PATCH",
        body: JSON.stringify({}),
      });
      setMessage("SOS task accepted.");
      setSosId("");
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!photoFile) return;
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData();
    data.append("photo", photoFile);
    try {
      const photo = await apiRequest<{ id: string; thumb_key: string | null }>(
        `/core/animals/${photoAnimalId}/photos`,
        { method: "POST", body: data },
      );
      setMessage(
        `Photo uploaded. WebP thumbnail is being prepared at /media/thumbs/${photo.id}.webp.`,
      );
      setPhotoFile(null);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  if (user?.role !== "SHELTER" && user?.role !== "ADMIN") {
    return (
      <section className="workspace-gate">
        <p className="eyebrow">SHELTER TOOLS</p>
        <h1>Shelter workspace</h1>
        <StatusMessage kind="info">
          Sign in with a SHELTER or ADMIN demo account to manage profiles,
          custom fields, photos, and applications.
        </StatusMessage>
      </section>
    );
  }

  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">SHELTER OPERATIONS</p>
          <h1>Shelter workspace</h1>
          <p className="muted">
            Manage animal profiles and respond to adoption and rescue activity.
          </p>
        </div>
        <span className="role-pill role-shelter">{user.role}</span>
      </div>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      <div className="workspace-grid">
        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">01</span>
            <div>
              <h2>Dynamic schema builder</h2>
              <p>New fields appear in the profile form immediately.</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void addField(event)}
          >
            <label>
              Species
              <select
                value={speciesId}
                onChange={(event) => setSpeciesId(event.target.value)}
                required
              >
                {species.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Field label
                <input
                  value={fieldLabel}
                  onChange={(event) => setFieldLabel(event.target.value)}
                  required
                />
              </label>
              <label>
                Field key
                <input
                  pattern="[a-z][a-z0-9_]{0,62}"
                  value={fieldKey}
                  onChange={(event) => setFieldKey(event.target.value)}
                  placeholder="coat_color"
                  required
                />
              </label>
            </div>
            <label>
              Type
              <select
                value={fieldType}
                onChange={(event) =>
                  setFieldType(event.target.value as FieldType)
                }
              >
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="bool">Yes / No</option>
                <option value="enum">Options</option>
                <option value="date">Date</option>
              </select>
            </label>
            {fieldType === "enum" && (
              <label>
                Options (comma separated)
                <input
                  value={fieldOptions}
                  onChange={(event) => setFieldOptions(event.target.value)}
                  placeholder="short, medium, long"
                  required
                />
              </label>
            )}
            <div className="check-row">
              <label>
                <input
                  checked={fieldRequired}
                  onChange={(event) => setFieldRequired(event.target.checked)}
                  type="checkbox"
                />{" "}
                Required
              </label>
              <label>
                <input
                  checked={fieldFilterable}
                  onChange={(event) => setFieldFilterable(event.target.checked)}
                  type="checkbox"
                />{" "}
                Filterable
              </label>
            </div>
            <button
              className="button button-primary"
              disabled={busy || !speciesId}
              type="submit"
            >
              Add custom field
            </button>
          </form>
          {schema.length > 0 && (
            <div className="field-chips">
              {schema.map((field) => (
                <span key={field.id}>
                  {field.label}
                  <small>{field.type}</small>
                </span>
              ))}
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">02</span>
            <div>
              <h2>Create animal profile</h2>
              <p>Form fields are loaded from the active species schema.</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void createAnimal(event)}
          >
            <label>
              Species
              <select
                value={speciesId}
                onChange={(event) => setSpeciesId(event.target.value)}
                required
              >
                {species.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Animal name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
            {schema
              .filter((field) => field.active)
              .map((field) => (
                <label className="dynamic-field" key={field.id}>
                  {field.label}
                  {field.required && <span className="required-mark"> *</span>}
                  <ProfileFieldInput
                    field={field}
                    value={
                      attributes[field.key] ??
                      (field.type === "bool" ? false : "")
                    }
                    onChange={(value) =>
                      setAttributes((current) => ({
                        ...current,
                        [field.key]: value,
                      }))
                    }
                  />
                </label>
              ))}
            <button
              className="button button-primary"
              disabled={busy || !speciesId}
              type="submit"
            >
              Create profile
            </button>
          </form>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">03</span>
            <div>
              <h2>Animal photo</h2>
              <p>Upload an original; the worker creates a WebP thumbnail.</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void uploadPhoto(event)}
          >
            <label>
              Animal ID
              <input
                value={photoAnimalId}
                onChange={(event) => setPhotoAnimalId(event.target.value)}
                required
              />
            </label>
            <label>
              Image
              <input
                accept="image/*"
                onChange={(event) =>
                  setPhotoFile(event.target.files?.[0] ?? null)
                }
                required
                type="file"
              />
            </label>
            <button
              className="button button-outline"
              disabled={busy || !photoFile}
              type="submit"
            >
              Upload photo
            </button>
          </form>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">04</span>
            <div>
              <h2>Review adoption</h2>
              <p>Move a pending application to approved or rejected.</p>
            </div>
          </div>
          <label>
            Application ID
            <input
              value={applicationId}
              onChange={(event) => setApplicationId(event.target.value)}
              placeholder="Paste application UUID"
            />
          </label>
          <div className="button-row">
            <button
              className="button button-primary"
              disabled={busy || !applicationId}
              onClick={() => void updateApplication("APPROVED")}
            >
              Approve
            </button>
            <button
              className="button button-danger"
              disabled={busy || !applicationId}
              onClick={() => void updateApplication("REJECTED")}
            >
              Reject
            </button>
          </div>
        </article>

        <article className="panel panel-span">
          <div className="panel-heading">
            <span className="step-number">05</span>
            <div>
              <h2>Accept SOS task</h2>
              <p>Paste a report ID to atomically accept an open rescue.</p>
            </div>
          </div>
          <form
            className="inline-form"
            onSubmit={(event) => void acceptSos(event)}
          >
            <label>
              SOS report ID
              <input
                value={sosId}
                onChange={(event) => setSosId(event.target.value)}
                placeholder="Paste SOS report UUID"
                required
              />
            </label>
            <button
              className="button button-primary"
              disabled={busy}
              type="submit"
            >
              Accept rescue task
            </button>
          </form>
        </article>
      </div>
    </section>
  );
}

function MedicalWorkspace({
  initialAnimalId,
  role,
}: {
  initialAnimalId: string;
  role: UserRole | null;
}): JSX.Element {
  const [animalId, setAnimalId] = useState(initialAnimalId);
  const [data, setData] = useState<MedicalRecordsResponse | null>(null);
  const [type, setType] = useState<MedicalRecordType>("VACCINATION");
  const [details, setDetails] = useState("");
  const [recordDate, setRecordDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [setClearance, setSetClearance] = useState(false);
  const [cleared, setCleared] = useState(true);
  const [validUntil, setValidUntil] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  type MedicalRecordType = "VACCINATION" | "TREATMENT" | "SURGERY" | "NOTE";

  useEffect(() => {
    if (initialAnimalId) setAnimalId(initialAnimalId);
  }, [initialAnimalId]);

  const loadRecords = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await apiRequest<MedicalRecordsResponse>(
        `/medical/animals/${animalId}/records`,
      );
      setData(result);
    } catch (caught) {
      setData(null);
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const addRecord = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const dto = {
      type,
      details,
      recordDate,
      ...(setClearance ? { clearance: { cleared, validUntil } } : {}),
    };
    try {
      await apiRequest(`/medical/animals/${animalId}/records`, {
        method: "POST",
        body: JSON.stringify(dto),
      });
      setMessage("Medical record saved.");
      setDetails("");
      await loadRecords();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">RESTRICTED CLINICAL DATA</p>
          <h1>Medical workspace</h1>
          <p className="muted">
            Every authorized access is audited. Only MEDICAL accounts can read
            or write records.
          </p>
        </div>
        {role && (
          <span className={`role-pill role-${role.toLowerCase()}`}>{role}</span>
        )}
      </div>
      {role !== "MEDICAL" && (
        <StatusMessage kind="info">
          Your current role is {role ?? "signed out"}. You can try the protected
          lookup below to see the gateway’s standardized 401/403 response; no
          medical data is returned.
        </StatusMessage>
      )}
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {message && <StatusMessage kind="success">{message}</StatusMessage>}
      <div className="workspace-grid medical-grid">
        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">01</span>
            <div>
              <h2>Animal medical history</h2>
              <p>Load records and latest clearance by animal UUID.</p>
            </div>
          </div>
          <form
            className="inline-form"
            onSubmit={(event) => void loadRecords(event)}
          >
            <label>
              Animal ID
              <input
                value={animalId}
                onChange={(event) => setAnimalId(event.target.value)}
                required
              />
            </label>
            <button
              className="button button-primary"
              disabled={busy}
              type="submit"
            >
              View records
            </button>
          </form>
          {data && (
            <div className="records-list">
              <div className="clearance-summary">
                <span>Latest clearance</span>
                <strong
                  className={
                    data.latestClearance?.cleared
                      ? "text-success"
                      : "text-muted"
                  }
                >
                  {data.latestClearance
                    ? data.latestClearance.cleared
                      ? "Cleared"
                      : "Not cleared"
                    : "No clearance"}
                </strong>
                {data.latestClearance?.valid_until && (
                  <small>Valid until {data.latestClearance.valid_until}</small>
                )}
              </div>
              {data.records.map((record) => (
                <article className="record-row" key={record.id}>
                  <div>
                    <strong>{record.type}</strong>
                    <time>{record.record_date}</time>
                  </div>
                  <p>{record.details}</p>
                </article>
              ))}
              {data.records.length === 0 && (
                <p className="muted">No medical records yet.</p>
              )}
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">02</span>
            <div>
              <h2>Add treatment or clearance</h2>
              <p>Record a vaccination, treatment, surgery, or note.</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void addRecord(event)}
          >
            <label>
              Animal ID
              <input
                value={animalId}
                onChange={(event) => setAnimalId(event.target.value)}
                required
              />
            </label>
            <label>
              Record type
              <select
                value={type}
                onChange={(event) =>
                  setType(event.target.value as MedicalRecordType)
                }
              >
                <option value="VACCINATION">Vaccination</option>
                <option value="TREATMENT">Treatment</option>
                <option value="SURGERY">Surgery</option>
                <option value="NOTE">Note</option>
              </select>
            </label>
            <label>
              Details
              <textarea
                required
                rows={3}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
              />
            </label>
            <label>
              Record date
              <input
                required
                type="date"
                value={recordDate}
                onChange={(event) => setRecordDate(event.target.value)}
              />
            </label>
            <label className="check-label">
              <input
                checked={setClearance}
                onChange={(event) => setSetClearance(event.target.checked)}
                type="checkbox"
              />{" "}
              Include health clearance
            </label>
            {setClearance && (
              <div className="clearance-fields">
                <label className="check-label">
                  <input
                    checked={cleared}
                    onChange={(event) => setCleared(event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Animal is cleared
                </label>
                <label>
                  Valid until
                  <input
                    required
                    type="date"
                    value={validUntil}
                    onChange={(event) => setValidUntil(event.target.value)}
                  />
                </label>
              </div>
            )}
            <button
              className="button button-primary"
              disabled={busy}
              type="submit"
            >
              Save medical record
            </button>
          </form>
        </article>
      </div>
    </section>
  );
}

interface SosDraft extends Coordinates {
  idempotencyKey: string;
  description: string;
}

const SOS_DRAFT_KEY = "pet-portal-sos-draft";

function createSosDraft(): SosDraft {
  return {
    idempotencyKey: newUuid(),
    description: "",
    lat: 30.0444,
    lng: 31.2357,
  };
}

function readSosDraft(): SosDraft {
  try {
    const value = localStorage.getItem(SOS_DRAFT_KEY);
    if (!value) return createSosDraft();
    const draft = JSON.parse(value) as Partial<SosDraft>;
    if (
      typeof draft.idempotencyKey === "string" &&
      typeof draft.description === "string" &&
      typeof draft.lat === "number" &&
      typeof draft.lng === "number"
    ) {
      return draft as SosDraft;
    }
  } catch {
    return createSosDraft();
  }
  return createSosDraft();
}

function RescueWorkspace({ species }: { species: Species[] }): JSX.Element {
  const [reports, setReports] = useState<LostFoundReport[]>([]);
  const [coordinates, setCoordinates] = useState<Coordinates>({
    lat: 30.0444,
    lng: 31.2357,
  });
  const [radiusKm, setRadiusKm] = useState(10);
  const [kind, setKind] = useState<"LOST" | "FOUND">("FOUND");
  const [speciesId, setSpeciesId] = useState(species[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [sosDraft, setSosDraft] = useState<SosDraft>(readSosDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!speciesId && species.length > 0) setSpeciesId(species[0].id);
  }, [species, speciesId]);

  useEffect(() => {
    localStorage.setItem(SOS_DRAFT_KEY, JSON.stringify(sosDraft));
  }, [sosDraft]);

  const selectCoordinates = (next: Coordinates): void => {
    setCoordinates(next);
    setSosDraft((current) => ({ ...current, ...next }));
  };

  const refreshReports = async (): Promise<void> => {
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({
        lat: String(coordinates.lat),
        lng: String(coordinates.lng),
        radiusKm: String(radiusKm),
      });
      setReports(
        await apiRequest<LostFoundReport[]>(
          `/rescue/lost-found?${query.toString()}`,
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refreshReports();
    // Load nearby pins once on entry; subsequent searches are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useDeviceLocation = (): void => {
    if (!navigator.geolocation) {
      setError(
        "Geolocation is not available; click the map to choose coordinates.",
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        selectCoordinates({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        }),
      () =>
        setError(
          "Location access was denied; click the map to choose coordinates.",
        ),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  };

  const submitLostFound = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const report = await apiRequest<LostFoundReport>("/rescue/lost-found", {
        method: "POST",
        body: JSON.stringify({
          kind,
          speciesId,
          description,
          lat: coordinates.lat,
          lng: coordinates.lng,
        }),
      });
      setMessage(`${report.kind} report submitted.`);
      setDescription("");
      await refreshReports();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const submitSos = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await apiRequest<{ reportId: string; status: string }>(
        "/rescue/sos",
        {
          method: "POST",
          headers: { "Idempotency-Key": sosDraft.idempotencyKey },
          body: JSON.stringify({
            lat: sosDraft.lat,
            lng: sosDraft.lng,
            description: sosDraft.description,
          }),
        },
      );
      setMessage(
        `SOS received (${response.reportId}, ${response.status}). Your report is safely recorded.`,
      );
      setSosDraft(createSosDraft());
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.status === 503) {
        setMessage(
          "Rescue service is temporarily unavailable. Your SOS draft and idempotency key are saved for retry.",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <div className="section-heading">
        <div>
          <p className="eyebrow">LOCAL RESPONSE</p>
          <h1>Rescue &amp; community map</h1>
          <p className="muted">
            Find nearby lost and found reports or send an emergency SOS.
          </p>
        </div>
        <button className="button button-outline" onClick={useDeviceLocation}>
          Use my location
        </button>
      </div>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}
      {message && (
        <StatusMessage
          kind={
            message.includes("temporarily unavailable") ? "info" : "success"
          }
        >
          {message}
        </StatusMessage>
      )}
      <div className="map-layout">
        <div className="map-panel">
          <PortalMap
            reports={reports}
            selected={coordinates}
            onSelect={selectCoordinates}
          />
          <div className="map-caption">
            <span>Click anywhere on the map to set report coordinates.</span>
            <button
              className="button button-outline"
              disabled={busy}
              onClick={() => void refreshReports()}
            >
              Refresh nearby pins
            </button>
          </div>
        </div>
        <div className="map-side-panel">
          <article className="panel">
            <p className="eyebrow">NEARBY REPORTS</p>
            <h2>
              {reports.length} pin{reports.length === 1 ? "" : "s"} nearby
            </h2>
            <div className="form-row">
              <label>
                Latitude
                <input readOnly value={coordinates.lat.toFixed(5)} />
              </label>
              <label>
                Longitude
                <input readOnly value={coordinates.lng.toFixed(5)} />
              </label>
            </div>
            <label>
              Search radius
              <select
                value={radiusKm}
                onChange={(event) => setRadiusKm(Number(event.target.value))}
              >
                <option value={5}>5 km</option>
                <option value={10}>10 km</option>
                <option value={25}>25 km</option>
              </select>
            </label>
            <div className="report-list">
              {reports.slice(0, 8).map((report) => (
                <div className="report-row" key={report.id}>
                  <span className={`report-dot ${report.kind.toLowerCase()}`} />
                  <div>
                    <strong>{report.kind}</strong>
                    <p>{report.description}</p>
                  </div>
                </div>
              ))}
              {reports.length === 0 && (
                <p className="muted">No reports in this area yet.</p>
              )}
            </div>
          </article>
        </div>
      </div>

      <div className="rescue-forms">
        <article className="panel">
          <div className="panel-heading">
            <span className="step-number">01</span>
            <div>
              <h2>Lost or found report</h2>
              <p>
                Reports become map pins and FOUND reports trigger a 5 km match
                job.
              </p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void submitLostFound(event)}
          >
            <label>
              Report type
              <select
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value as "LOST" | "FOUND")
                }
              >
                <option value="FOUND">Found</option>
                <option value="LOST">Lost</option>
              </select>
            </label>
            <label>
              Species
              <select
                value={speciesId}
                onChange={(event) => setSpeciesId(event.target.value)}
                required
              >
                {species.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Description
              <textarea
                required
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the animal and where it was seen…"
              />
            </label>
            <p className="form-hint">
              Coordinates are selected from the map:{" "}
              {coordinates.lat.toFixed(4)}, {coordinates.lng.toFixed(4)}.
            </p>
            <button
              className="button button-primary"
              disabled={busy || !speciesId}
              type="submit"
            >
              Submit {kind.toLowerCase()} report
            </button>
          </form>
        </article>

        <article className="panel sos-panel">
          <div className="panel-heading">
            <span className="sos-icon">!</span>
            <div>
              <p className="eyebrow">EMERGENCY</p>
              <h2>Send a rescue SOS</h2>
              <p>Report an animal that needs urgent help.</p>
            </div>
          </div>
          <form
            className="stack-form"
            onSubmit={(event) => void submitSos(event)}
          >
            <label>
              What is happening?
              <textarea
                required
                rows={3}
                value={sosDraft.description}
                onChange={(event) =>
                  setSosDraft((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                placeholder="Describe the emergency…"
              />
            </label>
            <div className="coordinate-summary">
              <span>Selected location</span>
              <strong>
                {sosDraft.lat.toFixed(5)}, {sosDraft.lng.toFixed(5)}
              </strong>
            </div>
            <div className="idempotency-note">
              Draft key <code>{sosDraft.idempotencyKey.slice(0, 8)}…</code> is
              kept on this device until successful submission.
            </div>
            <button
              className="button button-danger button-wide"
              disabled={busy || !sosDraft.description.trim()}
              type="submit"
            >
              {busy ? "Sending…" : "Submit emergency SOS"}
            </button>
          </form>
        </article>
      </div>
    </section>
  );
}

export default App;
