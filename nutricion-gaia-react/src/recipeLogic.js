import { FOODS } from "./foods";
import { statusOf } from "./logic";
import { normalize } from "./ui";

// Tipos sugeridos. Se pueden cargar otros a mano.
export const RECIPE_TYPES = [
  "Snack",
  "Dulce",
  "Salado",
  "Desayuno / merienda",
  "Almuerzo / cena",
  "Panqueque",
  "Pan",
  "Galletitas",
  "Muffins / budín",
  "Sopa / puré",
  "Finger food (BLW)",
  "Sin sal",
  "Sin azúcar",
  "Sin huevo",
  "Sin lácteos",
  "Sin gluten",
  "Para freezar",
];

export const METHODS = ["Horno", "Sartén", "Hervido", "Vapor", "Airfryer", "Microondas", "Sin cocción"];

export const LIKED = [
  { id: "si", emoji: "😍", label: "Le encantó" },
  { id: "masomenos", emoji: "😐", label: "Más o menos" },
  { id: "no", emoji: "🙅", label: "No le gustó" },
];

// Palabras de recetas que no salen del nombre del catálogo. Las más largas
// ganan: "harina de avena" es avena, "harina" sola es trigo.
const EXTRA_ALIASES = {
  fideos: ["harina", "harina de trigo", "harina integral", "harina leudante", "trigo", "pan rallado", "rebozador"],
  avena: ["harina de avena", "copos de avena", "salvado de avena", "avena en hojuela", "hojuelas de avena"],
  arroz: ["harina de arroz", "arroz"],
  garbanzos: ["harina de garbanzo", "harina de garbanzos"],
  almendras: ["harina de almendras", "leche de almendras"],
  polenta: ["harina de maiz", "fecula de maiz"],
  choclo: ["maiz"],
  leche_vaca: ["leche", "crema de leche"],
  leche_formula: ["leche de formula", "formula"],
  leche_materna: ["leche materna"],
  yogur: ["yogurt", "yogur griego"],
  queso_blando: ["queso", "queso cremoso", "port salut", "mozzarella", "muzzarella"],
  huevo: ["huevos", "yema", "yemas", "clara", "claras"],
  banana: ["platano", "banano", "cambur"],
  vaca: ["carne", "carne picada", "nalga", "peceto", "cuadril", "bife", "lomo"],
  pollo: ["carne de pollo", "pechuga", "muslo"],
  cerdo: ["carne de cerdo", "bondiola"],
  calabaza: ["zapallo", "calabaza", "anco"],
  morron: ["pimiento", "aji morron"],
  mani: ["mantequilla de mani", "pasta de mani"],
  sesamo: ["tahini", "tahine"],
  chia: ["chia"],
  lino: ["lino"],
  aceite_oliva: ["oliva"],
  manteca: ["mantequilla"],
  palta: ["aguacate"],
  frutilla: ["fresa"],
  merluza: ["pescado blanco"],
  soja: ["tofu", "harina de soja"],
};

// Frases que no son del catálogo pero contienen una palabra que sí (ej.
// "harina de coco" no es trigo). Se tapan sin marcar ningún alimento.
const NOT_FOODS = ["harina de coco", "aceite de coco", "leche de coco", "polvo de hornear", "bicarbonato"];

// Lista de [alias normalizado, id], de más largo a más corto. id null = ignorar.
const ALIASES = (() => {
  const out = NOT_FOODS.map((n) => [normalize(n), null]);
  for (const f of FOODS) {
    const names = f.name
      .replace(/\(([^)]*)\)/g, "/$1")
      .split(/[/,]/)
      .map((s) => normalize(s.trim()))
      .filter((s) => s.length > 2);
    for (const n of names) out.push([n, f.id]);
    for (const n of EXTRA_ALIASES[f.id] || []) out.push([normalize(n), f.id]);
  }
  return out.sort((a, b) => b[0].length - a[0].length);
})();

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const ALIAS_RES = ALIASES.map(([alias, id]) => [new RegExp(`(^|[^a-z])${escapeRe(alias)}(s|es)?(?![a-z])`), id]);

// Ids del catálogo que aparecen en un renglón de ingrediente.
export function foodsInLine(line) {
  let text = normalize(line);
  const found = [];
  for (const [re, id] of ALIAS_RES) {
    const m = re.exec(text);
    if (!m) continue;
    if (id && !found.includes(id)) found.push(id);
    // Tapa lo encontrado para que un alias más corto no lo vuelva a contar.
    const start = m.index + m[1].length;
    const end = m.index + m[0].length;
    text = text.slice(0, start) + " ".repeat(end - start) + text.slice(end);
  }
  return found;
}

// Alimentos del catálogo de una receta, con su estado para Gaia.
export function recipeFoods(state, recipe) {
  const ids = [];
  for (const line of recipe.ingredients) for (const id of foodsInLine(line)) if (!ids.includes(id)) ids.push(id);
  return ids.map((id) => ({ id, status: statusOf(state, id) }));
}

// Achica la foto en el navegador y la devuelve como data URL JPEG.
export async function resizePhoto(file, max = 1280, quality = 0.82) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  let source = bitmap;
  let w;
  let h;
  if (bitmap) {
    w = bitmap.width;
    h = bitmap.height;
  } else {
    // Navegadores viejos sin createImageBitmap(File).
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("No se pudo leer la foto"));
      img.src = URL.createObjectURL(file);
    });
    w = source.naturalWidth;
    h = source.naturalHeight;
  }
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  if (bitmap) bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}
