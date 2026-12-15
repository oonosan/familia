const ENDPOINT = "/.netlify/functions/nutricion-data";

async function postAction(body) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error((await res.text()) || "Error de red");
  }
  return res.json();
}

export async function fetchState() {
  const res = await fetch(ENDPOINT, { cache: "no-store" });
  if (!res.ok) throw new Error("No se pudo cargar el registro");
  return res.json();
}

export function addItem(date, slot, food) {
  return postAction({ action: "addItem", date, slot, food: food.key, name: food.name, group: food.group });
}

export function removeItem(id) {
  return postAction({ action: "removeItem", id });
}

export function setNote(date, slot, note) {
  return postAction({ action: "setNote", date, slot, note });
}

export function setStatus(food, status) {
  return postAction({ action: "setStatus", food, status });
}

export function startTrial(food, date) {
  return postAction({ action: "startTrial", food: food.key, name: food.name, date });
}

export function endTrial(id, result, date) {
  return postAction({ action: "endTrial", id, result, date });
}

export function editTrial(id, date) {
  return postAction({ action: "editTrial", id, date });
}

export function deleteTrial(id) {
  return postAction({ action: "deleteTrial", id });
}

// key: la del alimento propio que se edita (null para uno nuevo).
export function saveFood(key, food) {
  return postAction({ action: "saveFood", key, food });
}

export function addReaction(date, symptoms, suspects, note) {
  return postAction({ action: "addReaction", date, symptoms, suspects, note });
}

export function deleteReaction(id) {
  return postAction({ action: "deleteReaction", id });
}

// photo: "keep" | "remove" | data URL de un JPEG nuevo.
export function saveRecipe(id, recipe, photo = "keep") {
  return postAction({ action: "saveRecipe", id, recipe, photo });
}

export function setRecipeLiked(id, liked) {
  return postAction({ action: "setRecipeLiked", id, liked });
}

export function deleteRecipe(id) {
  return postAction({ action: "deleteRecipe", id });
}

export function photoUrl(photo) {
  return `${ENDPOINT}?foto=${photo}`;
}
