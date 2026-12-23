// Datenordner und Fehler mit Statuscode: die Grundlage aller Servermodule, ohne eigene Abhängigkeiten.
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.YGGDRASIL_DATA || process.env.WELTENBUCH_DATA || 'welten');

export class HttpError extends Error {
  /** `kopf`: zusätzliche Kopfzeilen der Antwort, z. B. Retry-After (P27) */
  constructor(status, message, kopf) {
    super(message);
    this.status = status;
    this.kopf = kopf;
  }
}
