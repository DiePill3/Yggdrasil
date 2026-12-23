// Gemeinsam für die Import-Skripte (P23): zu welcher Welt gehört der angegebene Name? Bricht mit einer Erklärung ab.
import { kontenLaden } from '../server/konten.mjs';
import { weltFuerSkript } from '../server/besitz.mjs';

export async function weltFuerImport(eingabe, flags) {
  try {
    await kontenLaden();
    return await weltFuerSkript(eingabe, flags.find((f) => f.startsWith('--konto='))?.slice(8));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
