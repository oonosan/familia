import { useState } from "react";
import { saveFood, setStatus, startTrial } from "./api";
import { ALLERGENS, EFFECTS, FOODS, GROUPS, NUTRIENTS, NUTRIENT_BY_ID } from "./foods";
import { capitalize, customFoods, nextNewFoodDate, formatShort, statusOf } from "./logic";
import { Modal, StatusBadge, normalize } from "./ui";
import { PageIntro, Reveal } from "./motion";

const STATUS_FILTERS = [
  { id: "", name: "Todos" },
  { id: "seguro", name: "Introducidos" },
  { id: "prueba", name: "En prueba" },
  { id: "nuevo", name: "Sin introducir" },
  { id: "reaccion", name: "Dieron reacción" },
];

// Los alimentos propios sin grupo van a una sección aparte.
const OTHER_GROUP = { id: "otros", name: "Otros", emoji: "🍽️", color: "#9a9184" };
const SECTIONS = [...GROUPS, OTHER_GROUP];

export default function Catalog({ state, run, busy, today }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatusFilter] = useState("");
  const [effect, setEffect] = useState("");
  const [nutrient, setNutrient] = useState("");
  const [flags, setFlags] = useState({ allergen: false, histamina: false, hideAllergens: false });
  const [open, setOpen] = useState(null);
  // Ficha de alimento propio que se está editando: { key, food } (key null = nuevo).
  const [editing, setEditing] = useState(null);
  // Grupos plegados (se pliegan tocando el título).
  const [collapsed, setCollapsed] = useState(() => new Set());

  function toggleGroup(id) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const q = normalize(query.trim());
  const all = [...FOODS.map((f) => ({ ...f, key: f.id })), ...customFoods(state).values()];
  const foods = all.map((f) => ({ ...f, status: statusOf(state, f.key) })).filter((f) => {
    if (q && !normalize(f.name).includes(q)) return false;
    if (group && f.group !== group) return false;
    if (status === "nuevo" && f.status) return false;
    if (status && status !== "nuevo" && f.status !== status) return false;
    if (effect && f.effect !== effect) return false;
    if (nutrient && !f.nutrients.includes(nutrient)) return false;
    if (flags.allergen && !f.allergen) return false;
    if (flags.hideAllergens && f.allergen) return false;
    if (flags.histamina && !f.histamina) return false;
    return true;
  });

  const anyFilter = q || group || status || effect || nutrient || flags.allergen || flags.histamina || flags.hideAllergens;

  function clearFilters() {
    setQuery("");
    setGroup("");
    setStatusFilter("");
    setEffect("");
    setNutrient("");
    setFlags({ allergen: false, histamina: false, hideAllergens: false });
  }

  async function act(food, action) {
    if (action === "edit") {
      setEditing({ key: food.key, food });
      return;
    }
    const key = food.key;
    if (action === "trial") {
      const wait = nextNewFoodDate(state, today);
      if (wait && !window.confirm(`Todavía hay un alimento en prueba (lo ideal es esperar hasta el ${formatShort(wait)}). ¿Empezar igual?`)) return;
      await run(() => startTrial({ key, name: food.name }, today));
    } else {
      await run(() => setStatus(key, action));
    }
  }

  return (
    <>
      <PageIntro eyebrow="Catálogo" title="Alimentos de la mesa argentina.">
        Por grupo, con sus nutrientes, si es astringente o laxante y si es un alérgeno frecuente. Tocá uno para marcarlo.
      </PageIntro>

      <Reveal as="section" className="card filters" delay={0.2}>
        <input
          type="search"
          className="picker-search"
          placeholder="Buscar alimento…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chip-wrap">
          <button type="button" className={`toggle-chip${!group ? " on" : ""}`} onClick={() => setGroup("")}>
            Todos los grupos
          </button>
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`toggle-chip${group === g.id ? " on" : ""}`}
              style={{ "--g": g.color }}
              onClick={() => setGroup(group === g.id ? "" : g.id)}
            >
              {g.emoji} {g.name}
            </button>
          ))}
        </div>
        <div className="filter-row">
          <label>
            Estado
            <select value={status} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUS_FILTERS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fuente de
            <select value={nutrient} onChange={(e) => setNutrient(e.target.value)}>
              <option value="">Cualquier nutriente</option>
              {NUTRIENTS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Efecto
            <select value={effect} onChange={(e) => setEffect(e.target.value)}>
              <option value="">Todos</option>
              <option value="astringente">Astringente</option>
              <option value="laxante">Laxante</option>
              <option value="neutro">Neutro</option>
            </select>
          </label>
        </div>
        <div className="chip-wrap">
          <button
            type="button"
            className={`toggle-chip${flags.allergen ? " on" : ""}`}
            onClick={() => setFlags((f) => ({ ...f, allergen: !f.allergen, hideAllergens: false }))}
          >
            ⚑ Solo alérgenos frecuentes
          </button>
          <button
            type="button"
            className={`toggle-chip${flags.hideAllergens ? " on" : ""}`}
            onClick={() => setFlags((f) => ({ ...f, hideAllergens: !f.hideAllergens, allergen: false }))}
          >
            Sin alérgenos frecuentes
          </button>
          <button
            type="button"
            className={`toggle-chip${flags.histamina ? " on" : ""}`}
            onClick={() => setFlags((f) => ({ ...f, histamina: !f.histamina }))}
          >
            Pueden liberar histamina
          </button>
        </div>
        {nutrient && <p className="muted small">{NUTRIENT_BY_ID[nutrient].name}: {NUTRIENT_BY_ID[nutrient].info}.</p>}
        <p className="muted small">
          {foods.length} {foods.length === 1 ? "alimento" : "alimentos"}
          {anyFilter && (
            <>
              {" · "}
              <button type="button" className="btn-link small" onClick={clearFilters}>
                Limpiar filtros
              </button>
            </>
          )}
          {" · "}
          <button type="button" className="btn-link small" onClick={() => setEditing({ key: null, food: { name: capitalize(query) } })}>
            + Agregar alimento propio
          </button>
        </p>
      </Reveal>

      {SECTIONS.map((g) => {
        const list = foods.filter((f) => (f.group || OTHER_GROUP.id) === g.id);
        if (list.length === 0) return null;
        const isOpen = !collapsed.has(g.id);
        return (
          <Reveal as="section" key={g.id} className={`catalog-group${isOpen ? "" : " collapsed"}`} style={{ "--g": g.color }}>
            <h2 className="serif">
              <button type="button" className="group-toggle" aria-expanded={isOpen} onClick={() => toggleGroup(g.id)}>
                <span className="icon-tile" style={{ "--g": g.color }} aria-hidden="true">
                  {g.emoji}
                </span>
                {g.name}
                <span className="group-count">{list.length}</span>
                <span className="chevron" aria-hidden="true" />
              </button>
            </h2>
            {isOpen && (
              <ul className="food-list">
                {list.map((f) => (
                  <FoodRow key={f.key} food={f} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} busy={busy} onAct={(a) => act(f, a)} />
                ))}
              </ul>
            )}
          </Reveal>
        );
      })}

      {editing && (
        <Modal title={editing.key ? `Editar ${editing.food.name}` : "Nuevo alimento propio"} onClose={() => setEditing(null)}>
          <FoodForm
            food={editing.food}
            busy={busy}
            onCancel={() => setEditing(null)}
            onSave={async (food) => {
              if (await run(() => saveFood(editing.key, food))) setEditing(null);
            }}
          />
        </Modal>
      )}

      <details className="card glossary">
        <summary>¿Para qué sirve cada nutriente?</summary>
        <dl>
          {NUTRIENTS.map((n) => (
            <div key={n.id}>
              <dt>{n.name}</dt>
              <dd>{n.info}</dd>
            </div>
          ))}
          <div>
            <dt>Astringente / laxante</dt>
            <dd>
              {EFFECTS.astringente.info} / {EFFECTS.laxante.info.toLowerCase()}. Depende mucho de la preparación y de cada
              chico.
            </dd>
          </div>
          <div>
            <dt>Pueden liberar histamina</dt>
            <dd>Pueden dar ronchas o enrojecimiento (sobre todo alrededor de la boca) sin que sea una alergia.</dd>
          </div>
        </dl>
      </details>
    </>
  );
}

function FoodRow({ food, open, onToggle, busy, onAct }) {
  return (
    <li className={`food-row${open ? " open" : ""}`}>
      <button type="button" className="food-row-main" onClick={onToggle} aria-expanded={open}>
        <span className="food-row-name">
          {food.name}
          {food.custom && <span className="badge badge-own">Propio</span>}
        </span>
        <StatusBadge status={food.status} />
      </button>
      <div className="food-row-tags">
        {food.custom && !food.hasDef && <span className="muted small">Sin ficha: tocalo y «Editar ficha» para cargar sus nutrientes.</span>}
        {food.effect !== "neutro" && (
          <span className={`badge effect-${food.effect}`} title={EFFECTS[food.effect].info}>
            {EFFECTS[food.effect].name}
          </span>
        )}
        {food.allergen && <span className="badge badge-allergen">⚑ {ALLERGENS[food.allergen]}</span>}
        {food.histamina && <span className="badge badge-hist">Histamina</span>}
        {food.nutrients.map((n) => (
          <span key={n} className="nutrient-tag" title={NUTRIENT_BY_ID[n].info}>
            {NUTRIENT_BY_ID[n].name}
          </span>
        ))}
      </div>
      {food.note && <p className="food-note">{food.note}</p>}
      {open && (
        <div className="food-actions">
          {food.status !== "seguro" && food.status !== "prueba" && (
            <button type="button" className="btn-small" disabled={busy} onClick={() => onAct("seguro")}>
              Ya lo come
            </button>
          )}
          {!food.status && (
            <button type="button" className="btn-small" disabled={busy} onClick={() => onAct("trial")}>
              Empezar prueba hoy
            </button>
          )}
          {food.status !== "reaccion" && food.status !== "prueba" && (
            <button type="button" className="btn-small" disabled={busy} onClick={() => onAct("reaccion")}>
              Le dio reacción
            </button>
          )}
          {(food.status === "seguro" || food.status === "reaccion") && (
            <button type="button" className="btn-small" disabled={busy} onClick={() => onAct(null)}>
              Quitar marca
            </button>
          )}
          {food.status === "prueba" && <span className="muted small">En prueba: se cierra desde «Alimentos nuevos».</span>}
          {food.custom && (
            <button type="button" className="btn-small" disabled={busy} onClick={() => onAct("edit")}>
              Editar ficha
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// Ficha de un alimento propio: lo mismo que trae cada alimento del catálogo.
function FoodForm({ food, busy, onSave, onCancel }) {
  const [form, setForm] = useState(() => ({
    name: food.name || "",
    group: food.group || "",
    nutrients: food.nutrients || [],
    effect: food.effect || "neutro",
    allergen: food.allergen || "",
    histamina: !!food.histamina,
    note: food.note || "",
  }));
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function toggleNutrient(id) {
    setForm((f) => ({ ...f, nutrients: f.nutrients.includes(id) ? f.nutrients.filter((n) => n !== id) : [...f.nutrients, id] }));
  }

  async function submit(e) {
    e.preventDefault();
    if (!form.name.trim()) return setError("Ponele un nombre.");
    setError(null);
    await onSave({ ...form, name: capitalize(form.name), group: form.group || null, allergen: form.allergen || null });
  }

  return (
    <form className="form food-form" onSubmit={submit}>
      <label className="field">
        Nombre
        <input type="text" required maxLength={80} value={form.name} onChange={set("name")} autoFocus />
      </label>
      {food.key && (
        <p className="muted small">Si le cambiás el nombre, se actualiza en todas las comidas, pruebas y reacciones donde aparece.</p>
      )}

      <div className="field-row">
        <label className="field">
          Grupo
          <select value={form.group} onChange={set("group")}>
            <option value="">Sin grupo (preparación, otro)</option>
            {GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.emoji} {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Efecto
          <select value={form.effect} onChange={set("effect")}>
            {Object.entries(EFFECTS).map(([id, e]) => (
              <option key={id} value={id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="field">
        Nutrientes
        <div className="chip-wrap">
          {NUTRIENTS.map((n) => (
            <button
              key={n.id}
              type="button"
              title={n.info}
              className={`toggle-chip${form.nutrients.includes(n.id) ? " on" : ""}`}
              onClick={() => toggleNutrient(n.id)}
            >
              {n.name}
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <label className="field">
          Alérgeno frecuente
          <select value={form.allergen} onChange={set("allergen")}>
            <option value="">No</option>
            {Object.entries(ALLERGENS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="check-line">
          <input type="checkbox" checked={form.histamina} onChange={(e) => setForm((f) => ({ ...f, histamina: e.target.checked }))} />
          Puede liberar histamina
        </label>
      </div>

      <label className="field">
        Descripción
        <textarea rows={3} maxLength={300} placeholder="Ej. Remojar y cocinar bien; pueden dar gases." value={form.note} onChange={set("note")} />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
