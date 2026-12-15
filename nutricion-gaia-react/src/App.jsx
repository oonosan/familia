import { useCallback, useEffect, useState } from "react";
import { fetchState } from "./api";
import { TRIAL_DAYS, activeTrials, foodInfo, formatShort, registerFoodDefs, todayISO, trialDay } from "./logic";
import Week from "./Week";
import NewFoods from "./NewFoods";
import Reactions from "./Reactions";
import Catalog from "./Catalog";
import Recipes from "./Recipes";
import { Reveal } from "./motion";

const POLL_MS = 20000;

const TABS = [
  { id: "semana", label: "Semana" },
  { id: "nuevos", label: "Alimentos nuevos" },
  { id: "reacciones", label: "Reacciones" },
  { id: "recetas", label: "Recetas" },
  { id: "catalogo", label: "Catálogo" },
];

function tabFromHash() {
  const id = window.location.hash.slice(1);
  return TABS.some((t) => t.id === id) ? id : "semana";
}

export default function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(tabFromHash);
  const [reactionDraft, setReactionDraft] = useState(null);
  const today = todayISO();
  // Las fichas de alimentos propios tienen que estar antes de que rendericen las pestañas.
  registerFoodDefs(state?.foods);

  const load = useCallback(async () => {
    try {
      setState(await fetchState());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  function goTo(id) {
    window.location.hash = id;
    setTab(id);
    window.scrollTo({ top: 0 });
  }

  // Corre una acción contra el servidor y reemplaza el estado con la
  // respuesta. Devuelve true si salió bien.
  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      setState(await action());
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function reportReaction(draft) {
    setReactionDraft(draft);
    goTo("reacciones");
  }

  if (!state) {
    return (
      <main className="wrap loading">
        <p className="eyebrow">Cargando…</p>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  const trials = activeTrials(state);
  const shared = { state, run, busy, today };

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="#semana" onClick={() => goTo("semana")}>
            <span className="brand-mark" aria-hidden="true">
              🍓
            </span>
            <span className="brand-name">Nutrición de Gaia</span>
          </a>
          <nav className="tabs" aria-label="Secciones">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tab${tab === t.id ? " active" : ""}`}
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => goTo(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <a className="btn-secondary back" href="/">
            ← Familia
          </a>
        </div>
      </header>

      <main className="wrap" key={tab}>
        {error && <p className="error">{error}</p>}

        {trials.length > 0 && tab !== "nuevos" && tab !== "semana" && (
          <Reveal as="button" type="button" className="trial-banner" delay={0.5} onClick={() => goTo("nuevos")}>
            <span className="eyebrow live">En prueba</span>
            {trials.map((t) => {
              const day = trialDay(t, today);
              return (
                <span key={t.id}>
                  <strong>{foodInfo(t.food, t).name}</strong>{" "}
                  {day <= TRIAL_DAYS ? `· día ${day} de ${TRIAL_DAYS}` : `desde el ${formatShort(t.start)} · ¿cómo le fue?`}
                </span>
              );
            })}
          </Reveal>
        )}

        {tab === "semana" && <Week {...shared} goTo={goTo} />}
        {tab === "nuevos" && <NewFoods {...shared} onReaction={reportReaction} />}
        {tab === "reacciones" && (
          <Reactions {...shared} draft={reactionDraft} clearDraft={() => setReactionDraft(null)} />
        )}
        {tab === "recetas" && <Recipes {...shared} />}
        {tab === "catalogo" && <Catalog {...shared} />}
      </main>
    </>
  );
}
