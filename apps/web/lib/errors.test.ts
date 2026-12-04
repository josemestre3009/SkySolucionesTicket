import assert from "node:assert/strict";
import { userErrorMessage } from "./errors";

assert.equal(userErrorMessage("email must be an email", 400), "El correo electrónico no es válido.");
assert.equal(userErrorMessage("Bad Request", 400), "Revisa los datos ingresados e intenta nuevamente.");
assert.equal(userErrorMessage("Internal Server Error", 500), "Ocurrió un problema en el servidor. Intenta nuevamente.");
assert.equal(userErrorMessage(["email must be an email", "name must be a string"], 400), "El correo electrónico no es válido.");
assert.equal(userErrorMessage("Unknown database detail", 409), "La operación entra en conflicto con información existente.");
