const translations: Array<[RegExp, string]> = [
  [/email must be an email/i, "El correo electrónico no es válido."],
  [/must be longer than or equal to (\d+) characters/i, "El campo debe tener al menos $1 caracteres."],
  [/must be a string/i, "El campo contiene un valor inválido."],
  [/should not be empty/i, "Falta completar un campo obligatorio."],
  [/unauthorized/i, "Tu sesión venció. Inicia sesión nuevamente."],
  [/forbidden/i, "No tienes permiso para realizar esta acción."],
];

export function userErrorMessage(message: unknown, status?: number) {
  const text = String(Array.isArray(message) ? message[0] : message || "");
  for (const [pattern, replacement] of translations) {
    if (pattern.test(text)) return replacement.replace("$1", text.match(pattern)?.[1] || "");
  }
  if (status === 400) return "Revisa los datos ingresados e intenta nuevamente.";
  if (status === 401) return "Tu sesión venció. Inicia sesión nuevamente.";
  if (status === 403) return "No tienes permiso para realizar esta acción.";
  if (status === 404) return "No encontramos la información solicitada.";
  if (status === 409) return "La operación entra en conflicto con información existente.";
  if (status && status >= 500) return "Ocurrió un problema en el servidor. Intenta nuevamente.";
  return "No pudimos completar la operación. Intenta nuevamente.";
}
