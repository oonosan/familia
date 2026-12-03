import { useEffect, useMemo, useRef, useState } from "react";
import { GROUPS } from "./foods";
import {
  SLOTS,
  TRIAL_DAYS,
  activeTrials,
  addDays,
  analyzeDays,
  foodInfo,
  groupsOfDay,
  safeFoodsWith,
  statusOf,
  suggestNewFoods,
  weekDays,
  weekLabel,
  weekStart,
  weekdayShort,
  formatShort,
  trialDay,
} from "./logic";
import { FoodChip } from "./ui";
import { PageIntro, Reveal } from "./motion";
import MealEditor from "./MealEditor";
import artwork from "./assets/frutillas.webp";

export default function Week({ state, run, busy, today, goTo }) {
  const [start, setStart] = useState(() => weekStart(today));
  const [editing, setEditing] = useState(null); // { date, slot }
  const days = weekDays(start);
  const scrollRef = useRef(null);

  // En el celu la grilla scrollea de costado: arrancar mostrando hoy.
  useEffect(() => {
    const el = scrollRef.current?.querySelector(".is-today");
    if (el) scrollRef.current.scrollLeft = Math.max(0, el.offsetLeft - 90);
  }, [start]);

  const cells = useMemo(() => {
    const map = new Map();
    for (const item of state.items) {
      const k = `${item.date}|${item.slot}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(item);
    }
    return map;
  }, [state.items]);

  const analysis = useMemo(() => analyzeDays(state, days), [state, days.join()]);

  const isCurrent = start === weekStart(today);

  return (
    <>
      <PageIntro eyebrow="Registro semanal" title="Lo que comió Gaia esta semana.">
        Tocá un casillero para cargar lo que comió. Cada punto de color debajo del día es un grupo de alimentos.
      </PageIntro>

      <WeekHero state={state} analysis={analysis} today={today} goTo={goTo} />

      <Reveal className="week-nav" delay={0.2}>
        <button type="button" className="round-btn" aria-label="Semana anterior" onClick={() => setStart(addDays(start, -7))}>
          ‹
        </button>
        <div className="week-label">
          <span className="eyebrow">{isCurrent ? "Esta semana" : "Otra semana"}</span>
          <strong>{weekLabel(start)}</strong>
        </div>
        <button type="button" className="round-btn" aria-label="Semana siguiente" onClick={() => setStart(addDays(start, 7))}>
          ›
        </button>
        {!isCurrent && (
          <button type="button" className="btn-secondary small today-btn" onClick={() => setStart(weekStart(today))}>
            Hoy
          </button>
        )}
      </Reveal>

      <Reveal className="week-scroll" delay={0.3}>
      <div className="week-scroll-inner" ref={scrollRef}>
        <table className="week-grid">
          <thead>
            <tr>
              <th className="slot-col" />
              {days.map((d) => {
                const covered = groupsOfDay(state, d);
                return (
                  <th key={d} className={d === today ? "is-today" : ""}>
                    <div className="day-name">
                      <span className="day-week">{weekdayShort(d)}</span>
                      <span className="day-date">{formatShort(d)}</span>
                    </div>
                    <div className="day-dots" title="Grupos de alimentos del día">
                      {GROUPS.map((g) => (
                        <i
                          key={g.id}
                          className={covered.has(g.id) ? "on" : ""}
                          style={{ "--g": g.color }}
                          title={`${g.name}${covered.has(g.id) ? "" : " (no comió)"}`}
                        />
                      ))}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {SLOTS.map((slot) => (
              <tr key={slot.id}>
                <th className="slot-col">{slot.name}</th>
                {days.map((d) => {
                  const items = cells.get(`${d}|${slot.id}`) || [];
                  const note = state.notes[`${d}|${slot.id}`];
                  return (
                    <td key={d} className={d === today ? "is-today" : ""}>
                      <button
                        type="button"
                        className="cell"
                        onClick={() => setEditing({ date: d, slot: slot.id })}
                        aria-label={`${slot.name} del ${formatShort(d)}`}
                      >
                        {items.map((i) => {
                          const info = foodInfo(i.food, i);
                          return <FoodChip key={i.id} name={info.name} group={info.group} status={statusOf(state, i.food)} />;
                        })}
                        {note && <span className="cell-note">{note}</span>}
                        {items.length === 0 && !note && <span className="cell-add">+</span>}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </Reveal>

      <p className="legend">
        <FoodChip name="Introducido" status="seguro" /> <FoodChip name="En prueba" status="prueba" />{" "}
        <FoodChip name="No introducido" status={null} /> <FoodChip name="Dio reacción" status="reaccion" />
      </p>

      <WeekAnalysis state={state} analysis={analysis} />

      {editing && (
        <MealEditor
          state={state}
          run={run}
          busy={busy}
          date={editing.date}
          slot={editing.slot}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

// Franja con la ilustración y tarjetas flotantes, como el hero de Invérix.
function WeekHero({ state, analysis, today, goTo }) {
  const trials = activeTrials(state);
  const missing = analysis.groups.filter((g) => g.level === "falta");

  return (
    <Reveal className="hero-art" delay={0.15}>
      <img className="hero-img" src={artwork} alt="" />
      <div className="float-card summary-card">
        <div className="float-head">
          <div>
            <p className="eyebrow">Resumen</p>
            <h3>Semana en curso</h3>
          </div>
        </div>
        <ul className="kv">
          <li>
            <span>Días registrados</span>
            <span className="kv-val">{analysis.recordedDays}/7</span>
          </li>
          <li>
            <span>Alimentos distintos</span>
            <span className="kv-val">{analysis.distinct.length}</span>
          </li>
          <li>
            <span>Grupos que faltan</span>
            {analysis.recordedDays === 0 ? (
              <span className="pill pill-neutral">Sin datos</span>
            ) : missing.length === 0 ? (
              <span className="pill pill-ok">Ninguno</span>
            ) : (
              <span className="pill pill-warn">{missing.length}</span>
            )}
          </li>
        </ul>
      </div>

      <div className="float-card trial-card">
        <p className="eyebrow live">En prueba</p>
        {trials.length === 0 ? (
          <p className="trial-card-text">Ningún alimento nuevo ahora.</p>
        ) : (
          trials.map((t) => {
            const day = trialDay(t, today);
            return (
              <p key={t.id} className="trial-card-text">
                <strong>{foodInfo(t.food, t).name}</strong>{" "}
                <span className="muted">
                  {day <= TRIAL_DAYS ? `día ${day} de ${TRIAL_DAYS}` : "¿cómo le fue?"}
                </span>
              </p>
            );
          })
        )}
        <div className="trial-card-foot">
          <span className="muted small">Uno nuevo cada {TRIAL_DAYS} días</span>
          <button type="button" className="btn btn-xs" onClick={() => goTo("nuevos")}>
            {trials.length ? "Ver prueba" : "Empezar"}
          </button>
        </div>
      </div>
    </Reveal>
  );
}

function WeekAnalysis({ state, analysis }) {
  const { recordedDays, groups, nutrients, distinct } = analysis;

  if (recordedDays === 0) {
    return (
      <Reveal as="section" className="card analysis">
        <p className="eyebrow">Análisis</p>
        <h2 className="serif">¿Qué le puede estar faltando?</h2>
        <p className="muted">Todavía no hay comidas registradas esta semana. Tocá un casillero del calendario para cargar lo que comió.</p>
      </Reveal>
    );
  }

  const missingGroups = groups.filter((g) => g.level !== "ok").map((g) => g.group.id);
  const missingNutrients = nutrients.filter((n) => n.level !== "ok").map((n) => n.nutrient.id);
  const toIntroduce = suggestNewFoods(state, { groups: missingGroups, nutrients: missingNutrients }, 6);

  return (
    <>
      <Reveal as="section" className="card analysis">
        <p className="eyebrow">Análisis</p>
        <h2 className="serif">¿Qué le puede estar faltando?</h2>
        <p className="muted">
          {recordedDays} {recordedDays === 1 ? "día registrado" : "días registrados"} · {distinct.length} alimentos distintos
        </p>

        <p className="eyebrow section-label">Grupos de alimentos</p>
        <ul className="meter-list">
          {groups.map(({ group, days, level }, idx) => {
            const safe = level !== "ok" ? safeFoodsWith(state, { group: group.id }) : [];
            return (
              <li key={group.id} className={`level-${level}`}>
                <div className="meter-row">
                  <span className="meter-name">
                    <span className="icon-tile" style={{ "--g": group.color }} aria-hidden="true">
                      {group.emoji}
                    </span>
                    {group.name}
                  </span>
                  <span className="meter-bar" style={{ "--g": group.color }}>
                    <i style={{ "--w": `${(days / recordedDays) * 100}%`, "--d": `${0.2 + idx * 0.06}s` }} />
                  </span>
                  <span className="meter-count">
                    {days}/{recordedDays}
                  </span>
                </div>
                {level !== "ok" && (
                  <p className="meter-hint">
                    <span className={`pill ${level === "falta" ? "pill-bad" : "pill-warn"}`}>
                      {level === "falta" ? "Falta" : "Poco"}
                    </span>{" "}
                    {safe.length > 0
                      ? `Ya come: ${safe.map((f) => f.name).join(", ")}.`
                      : "Todavía no introdujo ninguno de este grupo."}
                    {group.id === "lacteos" && " Si toma teta o mamadera, cargalo en la fila Teta / mamadera."}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Reveal>

      <Reveal as="section" className="card analysis">
        <p className="eyebrow">Nutrientes clave</p>
        <h2 className="serif">De dónde viene cada nutriente.</h2>
        <ul className="nutrient-list">
          {nutrients.map(({ nutrient, days, foods, level }, idx) => {
            const others =
              level !== "ok" ? safeFoodsWith(state, { nutrient: nutrient.id }).filter((f) => !foods.includes(f.name)) : [];
            return (
              <Reveal as="li" key={nutrient.id} className={`tile level-${level}`} delay={idx * 0.05}>
                <div className="tile-head">
                  <span className={`status-dot ${level}`} aria-hidden="true" />
                  <strong>{nutrient.name}</strong>
                  <span className={`pill ${level === "ok" ? "pill-ok" : level === "poco" ? "pill-warn" : "pill-bad"}`}>
                    {days === 0 ? "ningún día" : `${days} ${days === 1 ? "día" : "días"}`}
                  </span>
                </div>
                <div className="muted small">{foods.length > 0 ? `De: ${foods.join(", ")}` : nutrient.info}</div>
                {others.length > 0 && <div className="small">Ya come: {others.map((f) => f.name).join(", ")}</div>}
              </Reveal>
            );
          })}
        </ul>

        {toIntroduce.length > 0 && (missingGroups.length > 0 || missingNutrients.length > 0) && (
          <>
            <p className="eyebrow section-label">Para ir sumando · de a uno, cada {TRIAL_DAYS} días</p>
            <div className="chip-wrap">
              {toIntroduce.map((f) => (
                <FoodChip key={f.id} name={f.name} group={f.group} status={null} />
              ))}
            </div>
          </>
        )}

        <p className="disclaimer">
          Es orientativo, calculado con lo que cargaron en el calendario: no reemplaza lo que indique la nutricionista. La
          vitamina D viene sobre todo del sol y no se cuenta acá.
        </p>
      </Reveal>
    </>
  );
}
