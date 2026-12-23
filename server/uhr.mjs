// Uhr des Servers für alles mit Fristen (P27: Bremsen, Papierkorb der Welten, Protokoll). Nur Prüfskripte stellen sie vor.
let versatz = 0;
export const jetzt = () => Date.now() + versatz;
export const uhrVorstellen = (ms) => void (versatz += ms);
