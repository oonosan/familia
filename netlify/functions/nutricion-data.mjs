// Guarda/lee el registro de comidas, pruebas de alimentos nuevos y
// reacciones de Gaia en Netlify Blobs (store "nutricion-gaia"), compartido
// por todos los que entran con el PIN. Nada se guarda en localStorage.
//
// Las recetas van en el mismo estado; sus fotos, aparte en el store
// "nutricion-gaia-fotos" (una por receta, JPEG ya achicado en el navegador),
// y se sirven con GET ?foto=<id>.
//
// Los alimentos se identifican por "key": el id del catálogo del front
// (ej. "pollo") o "x:<nombre>" para los que se cargan a mano. De estos
// últimos, state.foods guarda la ficha (nombre, grupo, nutrientes, efecto…)
// que se completa desde el catálogo.
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const KEY = "state";
const SLOTS = new Set(["desayuno", "almuerzo", "merienda", "cena", "colacion", "mamadera"]);
const STATUSES = new Set(["seguro", "reaccion"]);
const RESULTS = new Set(["tolerado", "reaccion"]);
const LIKED = new Set(["si", "masomenos", "no"]);
const PHOTO_STORE = "nutricion-gaia-fotos";
const MAX_PHOTO_BYTES = 1_500_000;

// Lo mismo que usa el front (src/foods.js) para la ficha de un alimento propio.
const GROUP_IDS = new Set(["verduras", "frutas", "cereales", "legumbres", "lacteos", "carnes", "grasas"]);
const NUTRIENT_IDS = new Set([
  "proteinas", "hierro", "zinc", "calcio", "vitA", "vitC", "vitD", "vitE", "vitK",
  "vitB", "vitB12", "folatos", "omega3", "fibra", "potasio", "magnesio", "yodo",
]);
const EFFECT_IDS = new Set(["neutro", "astringente", "laxante"]);
const ALLERGEN_IDS = new Set(["leche", "huevo", "gluten", "mani", "frutos_secos", "soja", "pescado", "mariscos", "sesamo"]);

// Lo que comió sin problemas después de la reacción alérgica de la semana
// del 28/09/2026: punto de partida de los alimentos ya introducidos.
const INITIAL_SAFE = [
  "vaca",
  "pollo",
  "papa",
  "calabaza",
  "zanahoria",
  "batata",
  "arroz",
  "brocoli",
  "arandanos",
  "banana",
  "manzana",
  "pera",
  "chaucha",
  "arvejas",
];

export default async (req) => {
  const store = getStore({ name: "nutricion-gaia", consistency: "strong" });

  if (req.method === "GET") {
    const photo = new URL(req.url).searchParams.get("foto");
    if (photo) return servePhoto(photo);
    const saved = await store.get(KEY, { type: "json" });
    // Guarda las recetas iniciales apenas se crean, así sus ids no cambian
    // entre una lectura y la siguiente.
    if (!saved || !Array.isArray(saved.recipes)) {
      const state = withDefaults(saved || emptyState());
      await store.setJSON(KEY, state);
      return json(state);
    }
    return json(saved);
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  const state = withDefaults((await store.get(KEY, { type: "json" })) || emptyState());

  switch (body.action) {
    case "addItem": {
      if (!isValidDate(body.date) || !SLOTS.has(body.slot) || !isFoodKey(body.food) || !isText(body.name, 80)) {
        return bad("Datos inválidos");
      }
      state.items.push({
        id: randomUUID(),
        date: body.date,
        slot: body.slot,
        food: body.food,
        name: body.name.trim(),
        group: isText(body.group, 20) ? body.group : null,
      });
      break;
    }
    case "removeItem": {
      if (!state.items.some((i) => i.id === body.id)) return notFound();
      state.items = state.items.filter((i) => i.id !== body.id);
      break;
    }
    case "setNote": {
      if (!isValidDate(body.date) || !SLOTS.has(body.slot) || typeof body.note !== "string" || body.note.length > 300) {
        return bad("Datos inválidos");
      }
      const k = `${body.date}|${body.slot}`;
      if (body.note.trim()) state.notes[k] = body.note.trim();
      else delete state.notes[k];
      break;
    }
    case "setStatus": {
      if (!isFoodKey(body.food) || (body.status !== null && !STATUSES.has(body.status))) {
        return bad("Datos inválidos");
      }
      if (body.status) state.status[body.food] = body.status;
      else delete state.status[body.food];
      break;
    }
    case "startTrial": {
      if (!isFoodKey(body.food) || !isText(body.name, 80) || !isValidDate(body.date)) {
        return bad("Datos inválidos");
      }
      if (state.trials.some((t) => t.food === body.food && !t.result)) {
        return new Response("Ya hay una prueba abierta de ese alimento", { status: 409 });
      }
      state.trials.push({ id: randomUUID(), food: body.food, name: body.name.trim(), start: body.date, end: null, result: null });
      break;
    }
    case "endTrial": {
      const trial = state.trials.find((t) => t.id === body.id);
      if (!trial) return notFound();
      if (!RESULTS.has(body.result) || !isValidDate(body.date)) return bad("Datos inválidos");
      trial.result = body.result;
      trial.end = body.date;
      state.status[trial.food] = body.result === "tolerado" ? "seguro" : "reaccion";
      break;
    }
    case "editTrial": {
      const trial = state.trials.find((t) => t.id === body.id);
      if (!trial) return notFound();
      if (trial.result || !isValidDate(body.date)) return bad("Datos inválidos");
      trial.start = body.date;
      break;
    }
    case "deleteTrial": {
      if (!state.trials.some((t) => t.id === body.id)) return notFound();
      state.trials = state.trials.filter((t) => t.id !== body.id);
      break;
    }
    case "addReaction": {
      const suspects = Array.isArray(body.suspects) ? body.suspects.filter(isFoodKey).slice(0, 40) : [];
      if (!isValidDate(body.date) || !isText(body.symptoms, 500) || (body.note && !isText(body.note, 1000))) {
        return bad("Datos inválidos");
      }
      state.reactions.push({
        id: randomUUID(),
        date: body.date,
        symptoms: body.symptoms.trim(),
        suspects,
        note: body.note ? body.note.trim() : "",
      });
      break;
    }
    case "deleteReaction": {
      if (!state.reactions.some((r) => r.id === body.id)) return notFound();
      state.reactions = state.reactions.filter((r) => r.id !== body.id);
      break;
    }
    case "saveRecipe": {
      const recipe = cleanRecipe(body.recipe);
      if (!recipe) return bad("Datos inválidos");
      const existing = body.id ? state.recipes.find((r) => r.id === body.id) : null;
      if (body.id && !existing) return notFound();

      // photo: "keep" (default), "remove" o un JPEG en base64.
      let photo = existing ? existing.photo : null;
      if (typeof body.photo === "string" && body.photo !== "keep") {
        if (photo) await photoStore().delete(photo);
        photo = null;
        if (body.photo !== "remove") {
          const bytes = decodePhoto(body.photo);
          if (!bytes) return bad("La foto no es válida o es muy pesada");
          photo = randomUUID();
          await photoStore().set(photo, bytes);
        }
      }

      if (existing) {
        Object.assign(existing, recipe, { photo, updated: new Date().toISOString() });
      } else {
        state.recipes.push({ id: randomUUID(), ...recipe, photo, created: new Date().toISOString() });
      }
      break;
    }
    case "setRecipeLiked": {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) return notFound();
      if (body.liked !== null && !LIKED.has(body.liked)) return bad("Datos inválidos");
      recipe.liked = body.liked;
      break;
    }
    case "deleteRecipe": {
      const recipe = state.recipes.find((r) => r.id === body.id);
      if (!recipe) return notFound();
      if (recipe.photo) await photoStore().delete(recipe.photo);
      state.recipes = state.recipes.filter((r) => r.id !== body.id);
      break;
    }
    case "saveFood": {
      // Crea o edita la ficha de un alimento propio. Si cambia el nombre,
      // cambia su key y se actualiza en todos los registros.
      const food = cleanFood(body.food);
      if (!food || (body.key != null && !isCustomKey(body.key))) return bad("Datos inválidos");
      const newKey = customKey(food.name);
      const oldKey = body.key || newKey;
      if (newKey !== oldKey) {
        if (isUsed(state, newKey)) return bad(`Ya hay un alimento llamado «${food.name}»`);
        renameFood(state, oldKey, newKey);
      }
      state.foods[newKey] = food;
      for (const i of state.items) {
        if (i.food === newKey) Object.assign(i, { name: food.name, group: food.group });
      }
      for (const t of state.trials) if (t.food === newKey) t.name = food.name;
      break;
    }
    default:
      return bad("Acción desconocida");
  }

  await store.setJSON(KEY, state);
  return json(state);
};

function emptyState() {
  return {
    items: [],
    notes: {},
    status: Object.fromEntries(INITIAL_SAFE.map((id) => [id, "seguro"])),
    trials: [],
    reactions: [],
    recipes: initialRecipes(),
    foods: {},
  };
}

// Recetas con las que arranca la sección (se cargan una sola vez, la primera
// vez que se lee un estado guardado antes de que existieran las recetas).
const INITIAL_RECIPES = [
  {
    name: "Panqueques de pera y chía",
    types: ["Panqueque", "Dulce", "Desayuno / merienda", "Sin huevo", "Sin lácteos", "Sin azúcar"],
    ingredients: [
      "1 pera madura",
      "1/3 taza de avena en hojuela",
      "1 cda de chía hidratada",
      "1/2 taza de agua",
      "1 trozo de banano (opcional)",
    ],
    steps: "",
    method: "Sartén",
    temp: "",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Carrot cake",
    types: ["Muffins / budín", "Dulce", "Sin azúcar", "Sin lácteos", "Sin gluten"],
    ingredients: [
      "1 banana pisada",
      "1 zanahoria rallada",
      "2 huevos",
      "1 chorrito de aceite de oliva",
      "1 cucharadita de polvo de hornear",
      "1 cucharadita de canela",
      "1 taza de harina de coco",
    ],
    steps: [
      "Pisar la banana.",
      "Agregar la zanahoria rallada.",
      "Agregar los 2 huevos.",
      "Luego, un chorrito de aceite de oliva.",
      "Sumar la cucharadita de polvo de hornear y la de canela.",
      "Ir agregando la harina de coco hasta que la mezcla quede consistente.",
      "Aceitar y enharinar un molde de budín y volcar la mezcla.",
    ].join("\n"),
    method: "Horno",
    temp: "",
    cookTime: "20 a 30 min",
    prepTime: "",
    yield: "1 budín",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Budín de cacao, banana y zanahoria",
    types: ["Muffins / budín", "Dulce", "Sin azúcar", "Sin lácteos", "Sin gluten"],
    ingredients: [
      "Media zanahoria",
      "1 banana",
      "2 huevos",
      "2 cdas de cacao",
      "1 cdita de polvo de hornear",
      "Mantequilla de maní para decorar",
    ],
    steps: [
      "Procesar con la minipimer la banana con la zanahoria.",
      "Agregar el resto de los ingredientes y mezclar.",
      "Cocinar en horno o freidora de aire a 180 °C por 30 minutos.",
      "Decorar con mantequilla de maní.",
    ].join("\n"),
    method: "Horno",
    temp: "180 °C",
    cookTime: "30 min",
    prepTime: "",
    yield: "1 budín",
    storage: "",
    notes: "También sale en freidora de aire, a la misma temperatura y con el mismo tiempo.",
    source: "",
    liked: null,
  },
  {
    name: "Panqueques de espinaca",
    types: ["Panqueque", "Sin sal", "Sin azúcar", "Sin lácteos"],
    ingredients: ["1 puñado de espinaca", "Media pera", "1 huevo", "1/3 taza de avena"],
    steps: ["Licuar la espinaca, la pera, el huevo y la avena.", "Cocinar en la sartén."].join("\n"),
    method: "Sartén",
    temp: "",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Galletitas saladas de lentejas turcas",
    types: ["Galletitas", "Salado", "Snack", "Sin huevo", "Sin lácteos"],
    ingredients: [
      "150 g (¾ taza) de lentejas turcas",
      "30 cc (½ pocillo de café) de aceite de oliva",
      "60 g (½ taza) de harina: avena, integral o común, de arroz o sarraceno",
      "20 g (2 cucharadas) de semillas de girasol (opcional)",
    ],
    steps: "",
    method: "",
    temp: "",
    cookTime: "",
    prepTime: "",
    yield: "15 unidades",
    storage: "",
    notes: "La harina puede ser de avena, integral o común, de arroz o de trigo sarraceno: con arroz o sarraceno salen sin gluten.",
    source: "",
    liked: null,
  },
  {
    name: "Galletas de limón y coco",
    types: ["Galletitas", "Dulce", "Sin azúcar", "Sin lácteos", "Sin gluten"],
    ingredients: ["2 huevos", "El jugo de medio limón", "La ralladura de un limón", "100 g de coco rallado (aprox.)"],
    steps: [
      "Batir los huevos con el jugo de medio limón y la ralladura de un limón.",
      "Agregar el coco de a poco, hasta lograr una consistencia que permita armar las galletitas.",
      "Armar las galletitas y hornear a 180 °C por 10 a 12 minutos.",
    ].join("\n"),
    method: "Horno",
    temp: "180 °C",
    cookTime: "10 a 12 min",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Tortitas de lentejas y zanahoria",
    types: ["Salado", "Sin sal", "Sin azúcar", "Sin lácteos"],
    ingredients: ["2 cucharadas de lentejas", "Media zanahoria rallada", "2 o 3 cucharadas de harina de avena", "1 huevo"],
    steps: ["Mezclar todos los ingredientes.", "Cocinar en la sartén a fuego bajo."].join("\n"),
    method: "Sartén",
    temp: "Fuego bajo",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Bizcochitos de calabaza y semillas",
    types: ["Galletitas", "Salado", "Snack", "Sin huevo", "Sin lácteos"],
    ingredients: [
      "120 g (1 taza) de harina de soja",
      "120 g (1 taza) de harina integral",
      "1 cdita de sal",
      "100 g (½ taza) de puré de calabaza, en lo posible de calabaza al horno",
      "20 g (2 cdas soperas) de semillas (puede ser un mix)",
      "50 cc (¾ de pocillo de café) de aceite de oliva",
      "2 cditas de polvo de hornear",
    ],
    steps: [
      "Mezclar todos los ingredientes y formar una masa.",
      "Estirar con palo de amasar hasta dejar una masa de 1 cm aprox.",
      "Cortar con forma de bizcochitos.",
      "Pinchar la superficie con un tenedor.",
      "Hornear en bandeja para horno a 180 °C aprox. durante 10 a 15 minutos.",
    ].join("\n"),
    method: "Horno",
    temp: "180 °C",
    cookTime: "10 a 15 min",
    prepTime: "",
    yield: "",
    storage: "",
    notes:
      "Para reemplazar la harina de soja, usar otra que también aporte proteína: harina de garbanzos, de arvejas o de quinoa, o leche en polvo.",
    source: "",
    liked: null,
  },
  {
    name: "Panqueques de zanahoria y mandarina",
    types: ["Panqueque", "Dulce", "Sin azúcar", "Sin lácteos"],
    ingredients: ["1 zanahoria rallada", "½ banano", "1 huevo", "Jugo de mandarina", "3 cdas de harina"],
    steps: "",
    method: "Sartén",
    temp: "",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Galletitas de arveja",
    types: ["Galletitas", "Salado", "Snack", "Sin huevo"],
    ingredients: [
      "100 g de arvejas (las mejores son las congeladas)",
      "65 ml de agua",
      "170 g de harina leudante (si es otra harina, agregar ½ cdita de polvo de hornear)",
      "40 g de manteca",
      "Queso a gusto (opcional)",
      "Condimentos: ajo o cebolla en polvo",
    ],
    steps: [
      "Licuar las arvejas.",
      "Agregar la harina, el agua y la manteca.",
      "Mezclar.",
      "Amasar un poco a mano.",
      "Estirar en la placa de horno.",
      "Cortar las galletitas y pincharlas.",
      "Llevar al horno.",
    ].join("\n"),
    method: "Horno",
    temp: "",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Pan de lentejas",
    types: ["Pan", "Salado"],
    ingredients: [
      "400 g de lentejas remojadas",
      "2 huevos",
      "1 sobre de levadura",
      "1 pizca de sal",
      "1 taza de harina",
      "½ taza de agua",
      "3 cucharadas de aceite de oliva",
      "Semillas para espolvorear",
    ],
    steps: [
      "Licuar todos los ingredientes.",
      "Volcar en un molde y espolvorear semillitas por arriba.",
      "Hornear a 180 °C por 40 minutos.",
    ].join("\n"),
    method: "Horno",
    temp: "180 °C",
    cookTime: "40 min",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Panqueques de remolacha",
    types: ["Panqueque", "Salado", "Sin huevo"],
    ingredients: [
      "100 g de remolacha cocida",
      "190 ml de leche (la que quieras)",
      "1 pizca de sal",
      "½ taza de harina leudante",
    ],
    steps: ["Licuar todos los ingredientes.", "Cocinar en la sartén a fuego bajo."].join("\n"),
    method: "Sartén",
    temp: "Fuego bajo",
    cookTime: "",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Muffins de brócoli",
    types: ["Muffins / budín", "Salado", "Snack"],
    ingredients: [
      "3 huevos",
      "1 chorro de leche",
      "1 chorro de aceite de oliva",
      "1 taza de brócoli crudo bien picadito",
      "Queso rallado (opcional; puede ser levadura nutricional)",
      "100 g de harina, la que quieras (si no es leudante, agregar ½ cdita de polvo de hornear)",
      "Condimentos a gusto: ajo o cebolla en polvo, pimentón, cúrcuma, etc.",
    ],
    steps: ["Mezclar todos los ingredientes.", "Volcar en moldes de muffins y hornear 15 minutos."].join("\n"),
    method: "Horno",
    temp: "",
    cookTime: "15 min",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "Se hacen en un periquete.",
    source: "",
    liked: null,
  },
  {
    name: "Carrot cake (otra versión)",
    types: ["Muffins / budín", "Dulce", "Sin azúcar"],
    ingredients: [
      "½ zanahoria si es grande o 1 si es chica",
      "2 bananas",
      "2 huevos",
      "1 chorrito de esencia de vainilla",
      "3 cdas de leche (opcional)",
      "1 chorrito de almíbar de dátil (opcional)",
      "1 taza de harina de avena",
      "1 cdita de polvo de hornear",
    ],
    steps: [
      "Mezclar todos los ingredientes.",
      "Pasar a un molde enmantecado.",
      "Hornear a 180 °C por 35 minutos.",
    ].join("\n"),
    method: "Horno",
    temp: "180 °C",
    cookTime: "35 min",
    prepTime: "",
    yield: "1 budín",
    storage: "",
    notes: "",
    source: "",
    liked: null,
  },
  {
    name: "Bocaditos de brócoli y zanahoria",
    types: ["Finger food (BLW)", "Salado", "Snack", "Sin huevo", "Sin gluten"],
    ingredients: [
      "1 papa mediana",
      "1 taza de ramitos de brócoli",
      "1 taza de zanahoria picada",
      "¼ taza de queso parmesano rallado",
    ],
    steps: [
      "Cocinar al vapor la zanahoria, el brócoli y la papa hasta que estén blandos.",
      "Pasar todo a un bowl y pisar bien.",
      "Agregar el queso parmesano y mezclar.",
      "Formar bocaditos y ponerlos en una placa forrada.",
      "Hornear a 200 °C por 20 minutos o hasta que estén dorados.",
    ].join("\n"),
    method: "Horno",
    temp: "200 °C",
    cookTime: "20 min",
    prepTime: "",
    yield: "",
    storage: "",
    notes: "Ideales para BLW, para la vianda o como snack: fáciles de agarrar con las manitos.",
    source: "",
    liked: null,
  },
];

function initialRecipes() {
  return INITIAL_RECIPES.map((r) => ({ id: randomUUID(), ...r, photo: null, created: new Date().toISOString() }));
}

// Estados guardados antes de que existieran las recetas.
function withDefaults(state) {
  if (!Array.isArray(state.recipes)) state.recipes = initialRecipes();
  if (!state.foods || typeof state.foods !== "object") state.foods = {};
  return state;
}

function optText(s, max) {
  if (s == null || s === "") return "";
  if (typeof s !== "string" || s.length > max) return null;
  return s.trim();
}

function textList(list, maxItems, maxLen) {
  if (!Array.isArray(list) || list.length > maxItems) return null;
  if (!list.every((x) => typeof x === "string" && x.length <= maxLen)) return null;
  return list.map((x) => x.trim()).filter(Boolean);
}

// Valida y normaliza una receta que llega del front. null si algo no cierra.
function cleanRecipe(r) {
  if (!r || typeof r !== "object" || !isText(r.name, 100)) return null;
  const types = textList(r.types, 15, 30);
  const ingredients = textList(r.ingredients, 60, 150);
  const fields = {
    steps: optText(r.steps, 5000),
    method: optText(r.method, 40),
    temp: optText(r.temp, 40),
    cookTime: optText(r.cookTime, 40),
    prepTime: optText(r.prepTime, 40),
    yield: optText(r.yield, 80),
    storage: optText(r.storage, 300),
    notes: optText(r.notes, 1000),
    source: optText(r.source, 300),
  };
  if (!types || !ingredients || Object.values(fields).some((v) => v === null)) return null;
  if (fields.source && !/^https?:\/\//i.test(fields.source)) return null;
  const liked = r.liked == null ? null : LIKED.has(r.liked) ? r.liked : undefined;
  if (liked === undefined) return null;
  return { name: r.name.trim(), types: [...new Set(types)], ingredients, ...fields, liked };
}

function customKey(name) {
  return `x:${name.trim().toLowerCase()}`;
}

function isCustomKey(s) {
  return isFoodKey(s) && s.startsWith("x:");
}

// Valida y normaliza la ficha de un alimento propio. null si algo no cierra.
function cleanFood(f) {
  if (!f || typeof f !== "object" || !isText(f.name, 80)) return null;
  const nutrients = textList(f.nutrients ?? [], 20, 20);
  const note = optText(f.note, 300);
  const group = f.group || null;
  const effect = f.effect || "neutro";
  const allergen = f.allergen || null;
  if (!nutrients || note === null) return null;
  if (group && !GROUP_IDS.has(group)) return null;
  if (!EFFECT_IDS.has(effect) || (allergen && !ALLERGEN_IDS.has(allergen))) return null;
  if (!nutrients.every((n) => NUTRIENT_IDS.has(n))) return null;
  return { name: f.name.trim(), group, nutrients: [...new Set(nutrients)], effect, allergen, histamina: f.histamina === true, note };
}

function isUsed(state, key) {
  return (
    key in state.foods ||
    key in state.status ||
    state.items.some((i) => i.food === key) ||
    state.trials.some((t) => t.food === key) ||
    state.reactions.some((r) => r.suspects.includes(key))
  );
}

function renameFood(state, from, to) {
  for (const i of state.items) if (i.food === from) i.food = to;
  for (const t of state.trials) if (t.food === from) t.food = to;
  for (const r of state.reactions) r.suspects = r.suspects.map((k) => (k === from ? to : k));
  if (from in state.status) {
    state.status[to] = state.status[from];
    delete state.status[from];
  }
  delete state.foods[from];
}

function decodePhoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[1], "base64");
  // JPEG: empieza con FF D8 FF.
  if (buf.length > MAX_PHOTO_BYTES || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
}

async function servePhoto(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return notFound();
  const data = await photoStore().get(id, { type: "arrayBuffer" });
  if (!data) return notFound();
  // Cada foto nueva tiene un id nuevo, así que se puede cachear para siempre.
  return new Response(data, {
    status: 200,
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" },
  });
}

function isValidDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function isText(s, max) {
  return typeof s === "string" && s.trim().length > 0 && s.length <= max;
}

function isFoodKey(s) {
  return isText(s, 90);
}

function bad(msg) {
  return new Response(msg, { status: 400 });
}

function notFound() {
  return new Response("No encontrado", { status: 404 });
}

function json(data) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function photoStore() {
  return getStore({ name: PHOTO_STORE, consistency: "strong" });
}
