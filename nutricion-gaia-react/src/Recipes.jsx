import { useEffect, useMemo, useState } from "react";
import { deleteRecipe, photoUrl, saveRecipe, setRecipeLiked } from "./api";
import { ALLERGENS, FOOD_BY_ID } from "./foods";
import { LIKED, METHODS, RECIPE_TYPES, foodsInLine, recipeFoods, resizePhoto } from "./recipeLogic";
import { statusOf } from "./logic";
import { FoodChip, Modal, normalize } from "./ui";
import { PageIntro, Reveal } from "./motion";

const LIKED_BY_ID = Object.fromEntries(LIKED.map((l) => [l.id, l]));

const EMPTY = {
  name: "",
  types: [],
  ingredients: "",
  steps: "",
  method: "",
  temp: "",
  cookTime: "",
  prepTime: "",
  yield: "",
  storage: "",
  notes: "",
  source: "",
  liked: null,
};

export default function Recipes({ state, run, busy }) {
  const [query, setQuery] = useState("");
  const [types, setTypes] = useState([]);
  const [onlySafe, setOnlySafe] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(null); // null | "new" | id

  const recipes = useMemo(
    () =>
      state.recipes
        .map((r) => {
          const foods = recipeFoods(state, r);
          return { ...r, foods, pending: foods.filter((f) => f.status !== "seguro") };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "es")),
    [state]
  );

  // Tipos sugeridos primero, después los cargados a mano.
  const usedTypes = useMemo(() => {
    const used = new Set(recipes.flatMap((r) => r.types));
    return [...RECIPE_TYPES.filter((t) => used.has(t)), ...[...used].filter((t) => !RECIPE_TYPES.includes(t)).sort()];
  }, [recipes]);

  const q = normalize(query.trim());
  const shown = recipes.filter((r) => {
    if (types.length && !types.every((t) => r.types.includes(t))) return false;
    if (onlySafe && r.pending.length) return false;
    if (q && !normalize([r.name, ...r.ingredients, ...r.types].join(" ")).includes(q)) return false;
    return true;
  });

  const open = recipes.find((r) => r.id === openId);

  function toggleType(t) {
    setTypes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]));
  }

  if (editing) {
    const recipe = editing === "new" ? null : state.recipes.find((r) => r.id === editing);
    return (
      <RecipeForm
        state={state}
        recipe={recipe}
        busy={busy}
        onCancel={() => setEditing(null)}
        onSave={async (data, photo) => {
          const ok = await run(() => saveRecipe(recipe?.id, data, photo));
          if (ok) {
            setEditing(null);
            if (recipe) setOpenId(recipe.id);
          }
          return ok;
        }}
      />
    );
  }

  return (
    <>
      <PageIntro eyebrow="Recetas" title="Lo que cocinamos para Gaia.">
        Guardá las recetas que le hacen, con foto y tipo. Te avisa si alguna lleva un alimento que todavía no probó.
      </PageIntro>

      <Reveal as="section" className="card filters" delay={0.2}>
        <div className="recipe-toolbar">
          <input
            type="search"
            className="picker-search"
            placeholder="Buscar receta o ingrediente…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="btn" onClick={() => setEditing("new")}>
            + Nueva receta
          </button>
        </div>
        {usedTypes.length > 0 && (
          <div className="chip-wrap">
            {usedTypes.map((t) => (
              <button key={t} type="button" className={`toggle-chip${types.includes(t) ? " on" : ""}`} onClick={() => toggleType(t)}>
                {t}
              </button>
            ))}
          </div>
        )}
        {recipes.length > 0 && (
          <label className="check-line">
            <input type="checkbox" checked={onlySafe} onChange={(e) => setOnlySafe(e.target.checked)} />
            Solo recetas con todos los alimentos ya introducidos
          </label>
        )}
      </Reveal>

      {recipes.length === 0 ? (
        <Reveal as="section" className="card empty-recipes" delay={0.3}>
          <p className="big-emoji" aria-hidden="true">
            🥞
          </p>
          <p>Todavía no hay recetas. Carguen la primera: panqueques, budines, galletitas, lo que le guste a Gaia.</p>
        </Reveal>
      ) : shown.length === 0 ? (
        <p className="muted">Ninguna receta coincide con los filtros.</p>
      ) : (
        <div className="recipe-grid">
          {shown.map((r, i) => (
            <Reveal
              as="button"
              key={r.id}
              type="button"
              className="recipe-card"
              delay={0.25 + Math.min(i, 8) * 0.05}
              onClick={() => setOpenId(r.id)}
            >
              <RecipePhoto recipe={r} />
              <span className="recipe-card-body">
                <span className="recipe-card-name">
                  {r.name}
                  {r.liked && <span title={LIKED_BY_ID[r.liked].label}> {LIKED_BY_ID[r.liked].emoji}</span>}
                </span>
                <span className="recipe-types">
                  {r.types.slice(0, 4).map((t) => (
                    <span key={t} className="type-tag">
                      {t}
                    </span>
                  ))}
                  {r.types.length > 4 && <span className="type-tag">+{r.types.length - 4}</span>}
                </span>
                {r.pending.length > 0 && (
                  <span className="recipe-warn">
                    ⚠️ {r.pending.length === 1 ? "1 alimento" : `${r.pending.length} alimentos`} sin introducir
                  </span>
                )}
              </span>
            </Reveal>
          ))}
        </div>
      )}

      {open && (
        <RecipeDetail
          state={state}
          recipe={open}
          busy={busy}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setOpenId(null);
            setEditing(open.id);
          }}
          onLiked={(liked) => run(() => setRecipeLiked(open.id, liked))}
          onDelete={async () => {
            if (!window.confirm(`¿Eliminar la receta «${open.name}»? No se puede deshacer.`)) return;
            if (await run(() => deleteRecipe(open.id))) setOpenId(null);
          }}
        />
      )}
    </>
  );
}

function RecipePhoto({ recipe, large = false }) {
  if (recipe.photo) {
    return <img className={large ? "recipe-photo large" : "recipe-photo"} src={photoUrl(recipe.photo)} alt="" loading="lazy" />;
  }
  return (
    <span className={`recipe-photo placeholder${large ? " large" : ""}`} aria-hidden="true">
      {recipe.types.includes("Dulce") ? "🧁" : recipe.types.includes("Salado") ? "🥕" : "🥣"}
    </span>
  );
}

function lines(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

function RecipeDetail({ state, recipe, busy, onClose, onEdit, onLiked, onDelete }) {
  const steps = lines(recipe.steps).map((l) => l.replace(/^\d+[.)-]\s*/, ""));
  const cooking = [recipe.method, recipe.temp, recipe.cookTime].filter(Boolean).join(" · ");
  const allergens = [...new Set(recipe.foods.map((f) => FOOD_BY_ID[f.id].allergen).filter(Boolean))];

  return (
    <Modal title={recipe.name} onClose={onClose}>
      <div className="recipe-detail">
        <RecipePhoto recipe={recipe} large />

        {recipe.types.length > 0 && (
          <div className="recipe-types">
            {recipe.types.map((t) => (
              <span key={t} className="type-tag">
                {t}
              </span>
            ))}
          </div>
        )}

        <dl className="recipe-meta">
          {recipe.prepTime && (
            <div>
              <dt>⏱️ Preparación</dt>
              <dd>{recipe.prepTime}</dd>
            </div>
          )}
          {cooking && (
            <div>
              <dt>🔥 Cocción</dt>
              <dd>{cooking}</dd>
            </div>
          )}
          {recipe.yield && (
            <div>
              <dt>🍽️ Rinde</dt>
              <dd>{recipe.yield}</dd>
            </div>
          )}
        </dl>

        {recipe.pending.length > 0 && (
          <p className="warn-box">
            ⚠️ Tiene alimentos que Gaia todavía no probó o le dieron reacción:{" "}
            <strong>{recipe.pending.map((f) => FOOD_BY_ID[f.id].name).join(", ")}</strong>.
          </p>
        )}
        {allergens.length > 0 && (
          <p className="muted small">Alérgenos: {allergens.map((a) => ALLERGENS[a]).join(", ")}</p>
        )}

        <h3>Ingredientes</h3>
        <ul className="ingredient-list">
          {recipe.ingredients.map((line, i) => (
            <li key={i}>
              <span>{line}</span>
              {foodsInLine(line)
                .map((id) => ({ id, status: statusOf(state, id) }))
                .filter((f) => f.status !== "seguro")
                .map((f) => (
                  <FoodChip key={f.id} name={FOOD_BY_ID[f.id].name} group={FOOD_BY_ID[f.id].group} status={f.status} />
                ))}
            </li>
          ))}
        </ul>

        {steps.length > 0 && (
          <>
            <h3>Preparación</h3>
            <ol className="step-list">
              {steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </>
        )}

        {recipe.storage && (
          <>
            <h3>Conservación</h3>
            <p>{recipe.storage}</p>
          </>
        )}
        {recipe.notes && (
          <>
            <h3>Notas</h3>
            <p className="pre-line">{recipe.notes}</p>
          </>
        )}
        {recipe.source && (
          <p className="small">
            <a href={recipe.source} target="_blank" rel="noopener noreferrer">
              Ver receta original ↗
            </a>
          </p>
        )}

        <h3>¿Le gustó a Gaia?</h3>
        <div className="chip-wrap">
          {LIKED.map((l) => (
            <button
              key={l.id}
              type="button"
              className={`toggle-chip${recipe.liked === l.id ? " on" : ""}`}
              disabled={busy}
              onClick={() => onLiked(recipe.liked === l.id ? null : l.id)}
            >
              {l.emoji} {l.label}
            </button>
          ))}
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onEdit}>
            Editar
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={onDelete}>
            Eliminar
          </button>
        </div>
      </div>
    </Modal>
  );
}

function RecipeForm({ state, recipe, busy, onSave, onCancel }) {
  const [form, setForm] = useState(() =>
    recipe ? { ...EMPTY, ...recipe, ingredients: recipe.ingredients.join("\n") } : EMPTY
  );
  const [photo, setPhoto] = useState("keep"); // "keep" | "remove" | data URL
  const [photoBusy, setPhotoBusy] = useState(false);
  const [customType, setCustomType] = useState("");
  const [error, setError] = useState(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  function toggleType(t) {
    setForm((f) => ({ ...f, types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] }));
  }

  function addCustomType() {
    const t = customType.trim();
    if (!t) return;
    const known = [...RECIPE_TYPES, ...form.types].find((x) => normalize(x) === normalize(t));
    if (!form.types.includes(known || t)) toggleType(known || t);
    setCustomType("");
  }

  async function pickPhoto(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    try {
      setPhoto(await resizePhoto(file));
    } catch {
      setError("No se pudo leer la foto. Probá con otra.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const ingredientFoods = useMemo(() => {
    const ids = [];
    for (const l of lines(form.ingredients)) for (const id of foodsInLine(l)) if (!ids.includes(id)) ids.push(id);
    return ids.map((id) => ({ id, status: statusOf(state, id) }));
  }, [form.ingredients, state]);

  const allTypes = [...RECIPE_TYPES, ...form.types.filter((t) => !RECIPE_TYPES.includes(t))];
  const currentPhoto = photo === "keep" ? (recipe?.photo ? photoUrl(recipe.photo) : null) : photo === "remove" ? null : photo;

  async function submit(e) {
    e.preventDefault();
    const ingredients = lines(form.ingredients);
    if (!form.name.trim()) return setError("Ponele un nombre.");
    if (!ingredients.length) return setError("Cargá al menos un ingrediente.");
    if (ingredients.length > 60) return setError("Son demasiados ingredientes (máximo 60).");
    const source = form.source.trim();
    if (source && !/^https?:\/\//i.test(source)) return setError("El link tiene que empezar con http:// o https://");
    setError(null);
    const { id, photo: _p, created, updated, ...rest } = form;
    await onSave({ ...rest, ingredients, source }, photo);
  }

  return (
    <form className="card form recipe-form" onSubmit={submit}>
      <p className="eyebrow">Recetas</p>
      <h2 className="serif">{recipe ? "Editar receta" : "Nueva receta"}</h2>

      <label className="field">
        Nombre
        <input type="text" required maxLength={100} placeholder="Ej. Panqueques de banana y avena" value={form.name} onChange={set("name")} />
      </label>

      <div className="field">
        Foto
        <div className="photo-field">
          {currentPhoto ? (
            <img src={currentPhoto} alt="" className="photo-preview" />
          ) : (
            <span className="photo-preview placeholder" aria-hidden="true">
              📷
            </span>
          )}
          <div className="photo-actions">
            <label className="btn-small file-btn">
              {photoBusy ? "Procesando…" : currentPhoto ? "Cambiar foto" : "Subir foto"}
              <input type="file" accept="image/*" onChange={pickPhoto} disabled={photoBusy} />
            </label>
            {currentPhoto && (
              <button type="button" className="btn-link small" onClick={() => setPhoto(recipe?.photo ? "remove" : "keep")}>
                Quitar foto
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="field">
        Tipo
        <div className="chip-wrap">
          {allTypes.map((t) => (
            <button key={t} type="button" className={`toggle-chip${form.types.includes(t) ? " on" : ""}`} onClick={() => toggleType(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="inline-add">
          <input
            type="text"
            maxLength={30}
            placeholder="Otro tipo (ej. Sin frutos secos)"
            value={customType}
            onChange={(e) => setCustomType(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomType();
              }
            }}
          />
          <button type="button" className="btn-small" onClick={addCustomType} disabled={!customType.trim()}>
            Agregar
          </button>
        </div>
      </div>

      <label className="field">
        Ingredientes <span className="small muted">(uno por renglón, con la cantidad)</span>
        <textarea
          rows={7}
          placeholder={"1 banana madura\n3 cucharadas de avena\n1 huevo\nCanela"}
          value={form.ingredients}
          onChange={set("ingredients")}
        />
      </label>
      {ingredientFoods.length > 0 && (
        <div className="chip-wrap detected">
          <span className="small muted">Del catálogo:</span>
          {ingredientFoods.map((f) => (
            <FoodChip key={f.id} name={FOOD_BY_ID[f.id].name} group={FOOD_BY_ID[f.id].group} status={f.status} />
          ))}
        </div>
      )}

      <label className="field">
        Preparación <span className="small muted">(un paso por renglón)</span>
        <textarea
          rows={7}
          maxLength={5000}
          placeholder={"Pisar la banana con un tenedor.\nAgregar el huevo y la avena y mezclar.\nCocinar de a cucharadas en sartén aceitada, vuelta y vuelta."}
          value={form.steps}
          onChange={set("steps")}
        />
      </label>

      <div className="field">
        Cocción
        <div className="chip-wrap">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              className={`toggle-chip${form.method === m ? " on" : ""}`}
              onClick={() => setForm((f) => ({ ...f, method: f.method === m ? "" : m }))}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="field-row">
          <input type="text" maxLength={40} placeholder="Temperatura (ej. 180 °C, fuego medio)" value={form.temp} onChange={set("temp")} />
          <input type="text" maxLength={40} placeholder="Tiempo (ej. 20 min)" value={form.cookTime} onChange={set("cookTime")} />
        </div>
      </div>

      <div className="field-row">
        <label className="field">
          Tiempo de preparación
          <input type="text" maxLength={40} placeholder="Ej. 10 min" value={form.prepTime} onChange={set("prepTime")} />
        </label>
        <label className="field">
          Rinde
          <input type="text" maxLength={80} placeholder="Ej. 8 panqueques chicos" value={form.yield} onChange={set("yield")} />
        </label>
      </div>

      <label className="field">
        Conservación
        <input
          type="text"
          maxLength={300}
          placeholder="Ej. 2 días en la heladera, 1 mes en el freezer"
          value={form.storage}
          onChange={set("storage")}
        />
      </label>

      <label className="field">
        Notas
        <textarea rows={3} maxLength={1000} placeholder="Variantes, qué cambiar la próxima, cómo se la dimos…" value={form.notes} onChange={set("notes")} />
      </label>

      <label className="field">
        Link a la receta original
        <input type="url" maxLength={300} placeholder="https://…" value={form.source} onChange={set("source")} />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy || photoBusy}>
          {busy ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
